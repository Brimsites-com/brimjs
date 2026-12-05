import { createSign } from "node:crypto";
import { HttpError } from "../server/http.ts";
import {
  type DailyCount,
  type PageStats,
  type SiteStats,
  type StatsDays,
  type StatsSource,
  fillDays,
} from "./source.ts";

/** How the site reads its Google Analytics 4 property: its id and a service account allowed to view it. */
export interface GoogleAnalyticsConfig {
  /** The property's number, as Google Analytics shows it under Admin → Property details. */
  propertyId: string;
  /** The service account's address (`client_email` of its key). */
  clientEmail: string;
  /** The service account's private key, PEM (`private_key` of its key). */
  privateKey: string; // betterleaks:allow
}

const TOKEN_URL = "https://oauth2.googleapis.com/token"; // betterleaks:allow
const DATA_API = "https://analyticsdata.googleapis.com/v1beta";
const SCOPE = "https://www.googleapis.com/auth/analytics.readonly";
const TIMEOUT_MS = 15_000;
const TOP_PAGES = 8;
const SOURCES = 6;

interface Report {
  dimensionHeaders?: { name: string }[];
  metricHeaders?: { name: string }[];
  rows?: { dimensionValues?: { value?: string }[]; metricValues?: { value?: string }[] }[];
}

/** A report's rows as plain records: dimension names → strings, metric names → numbers. */
function rows(report: Report | undefined): Record<string, string | number>[] {
  const dimensions = (report?.dimensionHeaders ?? []).map((header) => header.name);
  const metrics = (report?.metricHeaders ?? []).map((header) => header.name);
  return (report?.rows ?? []).map((row) => {
    const record: Record<string, string | number> = {};
    dimensions.forEach((name, index) => (record[name] = row.dimensionValues?.[index]?.value ?? ""));
    metrics.forEach((name, index) => {
      const value = Number(row.metricValues?.[index]?.value ?? 0);
      record[name] = Number.isFinite(value) ? value : 0;
    });
    return record;
  });
}

const number = (value: string | number | undefined): number => (typeof value === "number" ? value : 0);

/** `20261205` → `2026-12-05`. */
const isoDate = (value: string): string => `${value.slice(0, 4)}-${value.slice(4, 6)}-${value.slice(6, 8)}`;

/** This period and the one just before it, named so the rows of a report say which they count. */
function periods(days: StatsDays) {
  return [
    { name: "current", startDate: `${days - 1}daysAgo`, endDate: "today" },
    { name: "previous", startDate: `${2 * days - 1}daysAgo`, endDate: `${days}daysAgo` },
  ];
}

function daily(report: Report | undefined, days: StatsDays): DailyCount[] {
  const counts = new Map<string, { views: number; visitors: number }>();
  for (const row of rows(report)) {
    const date = String(row.date ?? "");
    if (!/^\d{8}$/.test(date)) continue;
    counts.set(isoDate(date), { views: number(row.screenPageViews), visitors: number(row.activeUsers) });
  }
  return fillDays(counts, days);
}

/** The totals of a report asked over `periods`: one row per period. */
function totals(report: Report | undefined) {
  const all = rows(report);
  const of = (name: string) => all.find((row) => row.dateRange === name) ?? {};
  const current = of("current");
  const previous = of("previous");
  return {
    views: number(current.screenPageViews),
    visitors: number(current.activeUsers),
    previousViews: number(previous.screenPageViews),
    previousVisitors: number(previous.activeUsers),
  };
}

/**
 * Google Analytics 4, read with its Data API as a service account the owner gave Viewer access to the property.
 * Only the server talks to Google; the key never leaves it.
 */
export class GoogleAnalyticsSource implements StatsSource {
  readonly name = "Google Analytics";
  readonly #config: GoogleAnalyticsConfig;
  readonly #fetch: typeof fetch;
  readonly #now: () => number;
  #token: { value: string; until: number } | undefined;

  constructor(config: GoogleAnalyticsConfig, fetchImpl: typeof fetch = fetch, now: () => number = Date.now) {
    this.#config = { ...config, propertyId: config.propertyId.replace(/^properties\//, "") };
    this.#fetch = fetchImpl;
    this.#now = now;
  }

  async page(path: string, days: StatsDays): Promise<PageStats | null> {
    // A site may be measured with or without the trailing slash; both are the same page here.
    const values = path === "/" ? ["/"] : [path, `${path}/`];
    const dimensionFilter = { filter: { fieldName: "pagePath", inListFilter: { values } } };
    const metrics = [{ name: "screenPageViews" }, { name: "activeUsers" }];
    const [sum, byDay] = await this.#batch([
      { dateRanges: periods(days), metrics, dimensionFilter },
      { dateRanges: [periods(days)[0]], dimensions: [{ name: "date" }], metrics, dimensionFilter },
    ]);
    const { views, visitors, previousViews } = totals(sum);
    if (views === 0 && previousViews === 0) return null;
    return { path, days, views, visitors, previousViews, daily: daily(byDay, days) };
  }

  async site(days: StatsDays): Promise<SiteStats | null> {
    const current = [periods(days)[0]];
    const metrics = [{ name: "screenPageViews" }, { name: "activeUsers" }];
    const [sum, byDay, pages, channels] = await this.#batch([
      { dateRanges: periods(days), metrics },
      { dateRanges: current, dimensions: [{ name: "date" }], metrics },
      {
        dateRanges: current,
        dimensions: [{ name: "pagePath" }],
        metrics: [{ name: "screenPageViews" }],
        orderBys: [{ metric: { metricName: "screenPageViews" }, desc: true }],
        limit: TOP_PAGES,
      },
      {
        dateRanges: current,
        dimensions: [{ name: "sessionDefaultChannelGroup" }],
        metrics: [{ name: "sessions" }],
        orderBys: [{ metric: { metricName: "sessions" }, desc: true }],
        limit: SOURCES,
      },
    ]);
    const total = totals(sum);
    if (total.views === 0 && total.visitors === 0) return null;
    return {
      days,
      ...total,
      daily: daily(byDay, days),
      topPages: rows(pages)
        .map((row) => ({ path: String(row.pagePath ?? ""), views: number(row.screenPageViews) }))
        .filter((page) => page.path.startsWith("/") && page.views > 0),
      sources: rows(channels)
        .map((row) => ({ name: String(row.sessionDefaultChannelGroup ?? ""), visits: number(row.sessions) }))
        .filter((source) => source.name !== "" && source.visits > 0),
    };
  }

  /** Several reports in one call (Google takes up to five). */
  async #batch(requests: Record<string, unknown>[]): Promise<Report[]> {
    const url = `${DATA_API}/properties/${encodeURIComponent(this.#config.propertyId)}:batchRunReports`;
    const answer = await this.#call(url, {
      method: "POST",
      headers: { authorization: `Bearer ${await this.#accessToken()}`, "content-type": "application/json" },
      body: JSON.stringify({ requests }),
    });
    return Array.isArray(answer.reports) ? (answer.reports as Report[]) : [];
  }

  /** An access token for the service account, from a JWT it signs; kept until a minute before it runs out. */
  async #accessToken(): Promise<string> {
    const now = this.#now();
    if (this.#token && this.#token.until > now) return this.#token.value;
    const seconds = Math.floor(now / 1000);
    const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString("base64url");
    const unsigned = `${encode({ alg: "RS256", typ: "JWT" })}.${encode({
      iss: this.#config.clientEmail,
      scope: SCOPE,
      aud: TOKEN_URL,
      iat: seconds,
      exp: seconds + 3600,
    })}`;
    let signature: string;
    try {
      signature = createSign("RSA-SHA256").update(unsigned).sign(this.#config.privateKey, "base64url");
    } catch {
      throw new HttpError(502, "The Google Analytics key cannot be read: check BRIM_GA4_CREDENTIALS.");
    }
    const answer = await this.#call(TOKEN_URL, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
        assertion: `${unsigned}.${signature}`,
      }).toString(),
    });
    const token = answer.access_token; // betterleaks:allow
    if (typeof token !== "string") throw new HttpError(502, "Google gave an answer Brim does not understand.");
    const lifetime = typeof answer.expires_in === "number" ? answer.expires_in : 3600;
    this.#token = { value: token, until: now + Math.max(0, lifetime - 60) * 1000 };
    return token;
  }

  async #call(url: string, init: RequestInit): Promise<Record<string, unknown>> {
    let response: Response;
    try {
      response = await this.#fetch(url, { ...init, redirect: "error", signal: AbortSignal.timeout(TIMEOUT_MS) });
    } catch {
      throw new HttpError(502, "Google Analytics did not answer. Try again in a moment.");
    }
    const answer = (await response.json().catch(() => undefined)) as Record<string, unknown> | undefined;
    if (!response.ok || !answer || typeof answer !== "object") {
      const error = answer?.error as { message?: unknown } | string | undefined;
      const said =
        typeof error === "object" && typeof error.message === "string"
          ? error.message
          : typeof answer?.error_description === "string"
            ? answer.error_description
            : "";
      // Never 401 or 403: those would tell the editor its own sign-in failed, when it is the site's key.
      throw new HttpError(502, said ? `Google Analytics refused: ${said}` : "Google Analytics refused the request.");
    }
    return answer;
  }
}
