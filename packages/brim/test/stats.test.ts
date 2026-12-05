import { generateKeyPairSync, verify } from "node:crypto";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Accounts } from "../src/auth/accounts.ts";
import { can } from "../src/auth/permissions.ts";
import { resolveStats, statsConfigured } from "../src/config.ts";
import { DraftStore } from "../src/content/drafts.ts";
import { HistoryStore } from "../src/content/history.ts";
import { ItemStore } from "../src/content/items.ts";
import { ContentStore } from "../src/content/store.ts";
import { openDatabase } from "../src/db/libsql.ts";
import { migrate } from "../src/db/schema.ts";
import { FormStore } from "../src/forms/store.ts";
import type { Brim } from "../src/runtime/connect.ts";
import { type AdminHandler, createAdminHandler } from "../src/server/handler.ts";
import { CachedStatsSource, STATS_FAILED_MS, STATS_FRESH_MS } from "../src/stats/cache.ts";
import { GoogleAnalyticsSource } from "../src/stats/ga4.ts";
import { type StatsSource, fillDays, periodDates } from "../src/stats/source.ts";

const ORIGIN = "http://localhost:4321";
const EMAIL = "owner@example.test";
const PASSWORD = "correct horse battery"; // betterleaks:allow
const visitor = { clientAddress: "203.0.113.7" };
const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
const PEM = privateKey.export({ type: "pkcs8", format: "pem" }).toString();
const SERVICE_ACCOUNT = "stats-reader@example-project.iam.gserviceaccount.com";

let brim: Brim;

beforeEach(async () => {
  const db = openDatabase(":memory:");
  await migrate(db);
  brim = {
    db,
    content: new ContentStore(db),
    items: new ItemStore(db),
    forms: new FormStore(db),
    history: new HistoryStore(db),
    drafts: new DraftStore(db),
    accounts: new Accounts(db),
  };
  await brim.accounts.createUser(EMAIL, PASSWORD, "owner");
});

afterEach(() => vi.unstubAllEnvs());

function site(stats?: StatsSource): AdminHandler {
  return createAdminHandler({ brim, assetsDirectory: new URL("../editor-dist/", import.meta.url), stats });
}

async function call(admin: AdminHandler, path: string, cookie?: string): Promise<Response> {
  const response = await admin(new Request(`${ORIGIN}${path}`, { headers: cookie ? { cookie } : {} }), visitor);
  if (!response) throw new Error(`${path} was not handled`);
  return response;
}

async function signIn(admin: AdminHandler, email = EMAIL): Promise<string> {
  const response = await admin(
    new Request(`${ORIGIN}/admin/api/session`, {
      method: "POST",
      headers: { "content-type": "application/json", origin: ORIGIN },
      body: JSON.stringify({ email, password: PASSWORD }), // betterleaks:allow
    }),
    visitor,
  );
  return (response?.headers.get("set-cookie") ?? "").split(";")[0] ?? "";
}

// ---------------------------------------------------------------- a fake Google

interface GoogleCall {
  url: string;
  body: string;
  authorization: string | null;
}

/** A report as the Data API writes it. */
function report(dimensions: string[], metrics: string[], rows: [string[], number[]][]) {
  return {
    dimensionHeaders: dimensions.map((name) => ({ name })),
    metricHeaders: metrics.map((name) => ({ name, type: "TYPE_INTEGER" })),
    rows: rows.map(([values, counts]) => ({
      dimensionValues: values.map((value) => ({ value })),
      metricValues: counts.map((count) => ({ value: String(count) })),
    })),
  };
}

const today = new Date().toISOString().slice(0, 10).replaceAll("-", "");
const yesterday = new Date(Date.now() - 86_400_000).toISOString().slice(0, 10).replaceAll("-", "");

/** What the fake answers for one batch, by what it was asked: a page (filtered) or the whole site. */
function batchAnswer(body: { requests: { dimensionFilter?: unknown; dimensions?: { name: string }[] }[] }) {
  const page = body.requests[0]?.dimensionFilter !== undefined;
  const totals = report(
    ["dateRange"],
    ["screenPageViews", "activeUsers"],
    page
      ? [
          [["current"], [42, 30]],
          [["previous"], [21, 15]],
        ]
      : [
          [["current"], [900, 300]],
          [["previous"], [600, 250]],
        ],
  );
  const daily = report(
    ["date"],
    ["screenPageViews", "activeUsers"],
    [
      [[yesterday], page ? [12, 9] : [400, 120]],
      [[today], page ? [30, 21] : [500, 180]],
    ],
  );
  if (page) return { reports: [totals, daily] };
  return {
    reports: [
      totals,
      daily,
      report(
        ["pagePath"],
        ["screenPageViews"],
        [
          [["/"], [500]],
          [["/about"], [300]],
          [["(not set)"], [5]],
        ],
      ),
      report(
        ["sessionDefaultChannelGroup"],
        ["sessions"],
        [
          [["Organic Search"], [200]],
          [["Direct"], [120]],
        ],
      ),
    ],
  };
}

function fakeGoogle(answer: (url: string, body: string) => Response | undefined = () => undefined) {
  const calls: GoogleCall[] = [];
  const fetcher: typeof fetch = async (input, init) => {
    const url = String(input);
    const body = String(init?.body ?? "");
    calls.push({ url, body, authorization: new Headers(init?.headers).get("authorization") });
    const custom = answer(url, body);
    if (custom) return custom;
    if (url === "https://oauth2.googleapis.com/token") {
      return Response.json({ access_token: "ya29.test-token", expires_in: 3599, token_type: "Bearer" }); // betterleaks:allow
    }
    return Response.json(batchAnswer(JSON.parse(body)));
  };
  return { calls, fetcher };
}

const googleSource = (fetcher: typeof fetch, now?: () => number) =>
  new GoogleAnalyticsSource(
    { propertyId: "properties/412345678", clientEmail: SERVICE_ACCOUNT, privateKey: PEM }, // betterleaks:allow (a test key)
    fetcher,
    now,
  );

// ------------------------------------------------------------------------ tests

describe("visitor statistics: no source set up", () => {
  it("offers nothing: no capability, and the endpoints answer that there are no statistics", async () => {
    const admin = site();
    const cookie = await signIn(admin);
    const info = (await (await call(admin, "/admin/api/info")).json()) as { capabilities: string[] };
    expect(info.capabilities).not.toContain("stats");

    const page = await call(admin, "/admin/api/stats/page?path=/about", cookie);
    expect(page.status).toBe(200);
    expect(await page.json()).toEqual({ source: null, stats: null });
    expect(await (await call(admin, "/admin/api/stats/site?days=7", cookie)).json()).toEqual({
      source: null,
      stats: null,
    });
  });

  it("is off unless both the property id and a key are in the environment or the config", () => {
    vi.stubEnv("BRIM_GA4_PROPERTY_ID", "");
    vi.stubEnv("BRIM_GA4_CREDENTIALS", "");
    vi.stubEnv("BRIM_GA4_CREDENTIALS_FILE", "");
    expect(resolveStats(undefined)).toBeUndefined();
    expect(statsConfigured(undefined)).toBe(false);
    // A property id alone is not enough: the key is a secret and only comes from the environment.
    expect(resolveStats({ googleAnalytics: { propertyId: "412345678" } })).toBeUndefined();
    expect(statsConfigured({ googleAnalytics: { propertyId: "412345678" } })).toBe(false);
    vi.stubEnv("BRIM_GA4_CREDENTIALS", JSON.stringify({ client_email: SERVICE_ACCOUNT, private_key: PEM })); // betterleaks:allow (a test key)
    expect(resolveStats(undefined)).toBeUndefined();
    // Not a GA4 property number (a measurement id, say): off.
    expect(resolveStats({ googleAnalytics: { propertyId: "G-ABC123" } })).toBeUndefined();
  });
});

describe("visitor statistics: configuration", () => {
  const key = JSON.stringify({ type: "service_account", client_email: SERVICE_ACCOUNT, private_key: PEM }); // betterleaks:allow (a test key)
  const expected = { googleAnalytics: { propertyId: "412345678", clientEmail: SERVICE_ACCOUNT, privateKey: PEM } }; // betterleaks:allow (a test key)

  it("reads the key as JSON, as base64, or from a file, and the property id from the environment first", () => {
    vi.stubEnv("BRIM_GA4_PROPERTY_ID", "properties/412345678");
    vi.stubEnv("BRIM_GA4_CREDENTIALS", key);
    expect(resolveStats({ googleAnalytics: { propertyId: "1" } })).toEqual(expected);
    expect(statsConfigured(undefined)).toBe(true);

    vi.stubEnv("BRIM_GA4_CREDENTIALS", Buffer.from(key).toString("base64"));
    expect(resolveStats(undefined)).toEqual(expected);

    const directory = mkdtempSync(join(tmpdir(), "brim-stats-"));
    try {
      writeFileSync(join(directory, "key.json"), key);
      vi.stubEnv("BRIM_GA4_CREDENTIALS", "");
      vi.stubEnv("BRIM_GA4_CREDENTIALS_FILE", join(directory, "key.json"));
      vi.stubEnv("BRIM_GA4_PROPERTY_ID", "");
      expect(resolveStats({ googleAnalytics: { propertyId: "412345678" } })).toEqual(expected);
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  });

  it("stays off, with a warning, when the key cannot be read", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    vi.stubEnv("BRIM_GA4_PROPERTY_ID", "412345678");
    vi.stubEnv("BRIM_GA4_CREDENTIALS", '{"client_email": "only-half"}');
    expect(resolveStats(undefined)).toBeUndefined();
    expect(warn).toHaveBeenCalledOnce();
    expect(String(warn.mock.calls[0]?.[0])).not.toContain("only-half");
    warn.mockRestore();
  });
});

describe("visitor statistics from Google Analytics", () => {
  it("answers only signed-in users whose role may read statistics", async () => {
    const { calls, fetcher } = fakeGoogle();
    const admin = site(googleSource(fetcher));
    expect((await call(admin, "/admin/api/stats/page?path=/about")).status).toBe(401);
    expect((await call(admin, "/admin/api/stats/site")).status).toBe(401);
    expect(calls).toEqual([]);
    expect(can({ role: "owner" }, "stats")).toBe(true);
    expect(can({ role: "editor" }, "stats")).toBe(true);

    await brim.accounts.createUser("editor@example.test", PASSWORD, "editor");
    const editor = await signIn(admin, "editor@example.test");
    expect((await call(admin, "/admin/api/stats/site", editor)).status).toBe(200);
    const info = (await (await call(admin, "/admin/api/info")).json()) as { capabilities: string[] };
    expect(info.capabilities).toContain("stats");
  });

  it("refuses a period or an address it does not know, before asking Google", async () => {
    const { calls, fetcher } = fakeGoogle();
    const admin = site(googleSource(fetcher));
    const cookie = await signIn(admin);
    expect((await call(admin, "/admin/api/stats/site?days=365", cookie)).status).toBe(422);
    expect((await call(admin, "/admin/api/stats/page?path=about", cookie)).status).toBe(422);
    expect((await call(admin, "/admin/api/stats/page", cookie)).status).toBe(422);
    expect(calls).toEqual([]);
  });

  it("signs in to Google as the service account and asks the property for the page's views", async () => {
    const { calls, fetcher } = fakeGoogle();
    const admin = site(googleSource(fetcher));
    const cookie = await signIn(admin);
    const answer = (await (await call(admin, "/admin/api/stats/page?path=/about/&days=7", cookie)).json()) as any;

    expect(answer.source).toBe("Google Analytics");
    expect(answer.stats).toMatchObject({ path: "/about", days: 7, views: 42, visitors: 30, previousViews: 21 });
    // Every day of the period is there, oldest first; the days Google left out count zero.
    expect(answer.stats.daily).toHaveLength(7);
    expect(answer.stats.daily.at(-1)).toMatchObject({ views: 30, visitors: 21 });
    expect(answer.stats.daily.at(-2)).toMatchObject({ views: 12, visitors: 9 });
    expect(answer.stats.daily[0]).toMatchObject({ views: 0, visitors: 0 });

    const [token, batch] = calls;
    expect(token?.url).toBe("https://oauth2.googleapis.com/token");
    const assertion = new URLSearchParams(token?.body).get("assertion") ?? "";
    const [header = "", claims = "", signature = ""] = assertion.split(".");
    expect(
      verify("RSA-SHA256", Buffer.from(`${header}.${claims}`), publicKey, Buffer.from(signature, "base64url")),
    ).toBe(true);
    expect(JSON.parse(Buffer.from(claims, "base64url").toString())).toMatchObject({
      iss: SERVICE_ACCOUNT,
      scope: "https://www.googleapis.com/auth/analytics.readonly",
      aud: "https://oauth2.googleapis.com/token",
    });

    expect(batch?.url).toBe("https://analyticsdata.googleapis.com/v1beta/properties/412345678:batchRunReports");
    expect(batch?.authorization).toBe("Bearer ya29.test-token");
    const asked = JSON.parse(batch?.body ?? "{}");
    expect(asked.requests[0].dimensionFilter.filter).toEqual({
      fieldName: "pagePath",
      inListFilter: { values: ["/about", "/about/"] },
    });
    expect(asked.requests[0].dateRanges).toEqual([
      { name: "current", startDate: "6daysAgo", endDate: "today" },
      { name: "previous", startDate: "13daysAgo", endDate: "7daysAgo" },
    ]);
  });

  it("gives the whole site's numbers, top pages and where visits came from", async () => {
    const { fetcher } = fakeGoogle();
    const admin = site(googleSource(fetcher));
    const answer = (await (await call(admin, "/admin/api/stats/site?days=30", await signIn(admin))).json()) as any;
    expect(answer.stats).toMatchObject({
      days: 30,
      views: 900,
      visitors: 300,
      previousViews: 600,
      previousVisitors: 250,
      topPages: [
        { path: "/", views: 500 },
        { path: "/about", views: 300 },
      ],
      sources: [
        { name: "Organic Search", visits: 200 },
        { name: "Direct", visits: 120 },
      ],
    });
    expect(answer.stats.daily).toHaveLength(30);
  });

  it("answers no statistics when the property has no visits, so the editor shows nothing", async () => {
    const empty = { reports: [{ rows: [] }, { rows: [] }, { rows: [] }, { rows: [] }] };
    const { fetcher } = fakeGoogle((url) => (url.includes("batchRunReports") ? Response.json(empty) : undefined));
    const admin = site(googleSource(fetcher));
    const cookie = await signIn(admin);
    expect(await (await call(admin, "/admin/api/stats/page?path=/new", cookie)).json()).toEqual({
      source: "Google Analytics",
      stats: null,
    });
    expect((await (await call(admin, "/admin/api/stats/site", cookie)).json()).stats).toBeNull();
  });

  it("keeps answers for some minutes, shared by everyone, and the access token until it runs out", async () => {
    const { calls, fetcher } = fakeGoogle();
    const admin = site(googleSource(fetcher));
    const cookie = await signIn(admin);
    // Asked together and again: Google is asked once for the page, once for the site, with one token.
    await Promise.all([
      call(admin, "/admin/api/stats/page?path=/about", cookie),
      call(admin, "/admin/api/stats/page?path=/about", cookie),
    ]);
    await call(admin, "/admin/api/stats/page?path=/about", cookie);
    await call(admin, "/admin/api/stats/site", cookie);
    expect(calls.filter((entry) => entry.url.includes("batchRunReports"))).toHaveLength(2);
    expect(calls.filter((entry) => entry.url.includes("/token"))).toHaveLength(1);
  });

  it("says why Google refused, without passing the refusal on as the editor's own sign-in failing", async () => {
    const { fetcher } = fakeGoogle((url) =>
      url.includes("batchRunReports")
        ? Response.json(
            { error: { code: 403, message: "User does not have sufficient permissions for this property." } },
            { status: 403 },
          )
        : undefined,
    );
    const admin = site(googleSource(fetcher));
    const response = await call(admin, "/admin/api/stats/site", await signIn(admin));
    expect(response.status).toBe(502);
    expect(((await response.json()) as { error: string }).error).toBe(
      "Google Analytics refused: User does not have sufficient permissions for this property.",
    );
  });
});

describe("the statistics cache", () => {
  it("asks the source again once the numbers are older than the fresh time, and soon after a failure", async () => {
    let now = 1_000_000;
    let asked = 0;
    let fail = true;
    const source: StatsSource = {
      name: "Test",
      page: async () => {
        asked++;
        if (fail) throw new Error("down");
        return null;
      },
      site: async () => null,
    };
    const cached = new CachedStatsSource(source, () => now);

    await expect(cached.page("/", 30)).rejects.toThrow("down");
    await expect(cached.page("/", 30)).rejects.toThrow("down");
    expect(asked).toBe(1);
    now += STATS_FAILED_MS + 1;
    fail = false;
    await expect(cached.page("/", 30)).resolves.toBeNull();
    expect(asked).toBe(2);
    await cached.page("/", 30);
    expect(asked).toBe(2);
    // Another period or page is another question.
    await cached.page("/", 7);
    await cached.page("/about", 30);
    expect(asked).toBe(4);
    now += STATS_FRESH_MS + 1;
    await cached.page("/", 30);
    expect(asked).toBe(5);
  });
});

describe("days of a period", () => {
  it("lists every day ending today, and fills the days a source left out", () => {
    const end = new Date("2026-03-02T15:00:00Z");
    expect(periodDates(3, end)).toEqual(["2026-02-28", "2026-03-01", "2026-03-02"]);
    const filled = fillDays(new Map([["2026-03-01", { views: 4, visitors: 2 }]]), 3, end);
    expect(filled).toEqual([
      { date: "2026-02-28", views: 0, visitors: 0 },
      { date: "2026-03-01", views: 4, visitors: 2 },
      { date: "2026-03-02", views: 0, visitors: 0 },
    ]);
    // A source a timezone ahead already counts tomorrow: the period ends there instead.
    expect(fillDays(new Map([["2026-03-03", { views: 1, visitors: 1 }]]), 2, end).map((day) => day.date)).toEqual([
      "2026-03-02",
      "2026-03-03",
    ]);
  });
});
