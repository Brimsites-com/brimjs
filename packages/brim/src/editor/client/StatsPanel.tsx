import { useEffect, useId, useState } from "react";
import { type DailyCount, type PageStats, type SiteStats, type StatsDays, api } from "./api.ts";
import { Sidebar } from "./Sidebar.tsx";

const RANGES: { days: StatsDays; label: string }[] = [
  { days: 7, label: "7 days" },
  { days: 30, label: "30 days" },
  { days: 90, label: "90 days" },
];

const whole = new Intl.NumberFormat();
const compact = new Intl.NumberFormat(undefined, { notation: "compact", maximumFractionDigits: 1 });

/** `1240` → `1.2K`, for the bar and the button where room is short. */
export const compactNumber = (value: number): string => compact.format(value);

/** `2026-12-05` → `Dec 5`, read as the day it names wherever the editor is. */
function shortDate(date: string, weekday = false): string {
  return new Date(`${date}T00:00:00Z`).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
    ...(weekday && { weekday: "short" }),
  });
}

/** A small line of each day's views, for the editor's bar and the panel's page card. */
export function Sparkline({ values, width = 64, height = 18 }: { values: number[]; width?: number; height?: number }) {
  if (values.length < 2) return null;
  const top = Math.max(1, ...values);
  const points = values.map((value, index) => [
    (index * width) / (values.length - 1),
    height - 1.5 - (value / top) * (height - 3),
  ]);
  return (
    <svg
      className="brim-stats-sparkline"
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      aria-hidden="true"
    >
      <polyline points={points.map(([x, y]) => `${x?.toFixed(1)},${y?.toFixed(1)}`).join(" ")} />
    </svg>
  );
}

/** How a number moved since the period before: up, down or flat, in percent. Nothing when there was none before. */
function Trend({ now, before, days }: { now: number; before: number; days: StatsDays }) {
  if (before <= 0) return null;
  const change = Math.round(((now - before) / before) * 100);
  const direction = change > 0 ? "up" : change < 0 ? "down" : "flat";
  return (
    <span className="brim-stats__trend" data-direction={direction} title={`Compared with the ${days} days before`}>
      {direction === "up" ? "↑" : direction === "down" ? "↓" : "→"} {Math.abs(change)}%
    </span>
  );
}

/** Views per day as a soft area; hovering a day says its numbers above the chart. */
function DailyChart({ daily, label }: { daily: DailyCount[]; label: string }) {
  const [hover, setHover] = useState<number | null>(null);
  const gradient = useId();
  if (daily.length < 2) return null;
  const width = 300;
  const height = 96;
  const top = Math.max(1, ...daily.map((day) => day.views));
  const x = (index: number) => (index * width) / (daily.length - 1);
  const y = (views: number) => height - 2 - (views / top) * (height - 10);
  const line = daily.map((day, index) => `${x(index).toFixed(1)},${y(day.views).toFixed(1)}`).join(" ");
  const shown = hover === null ? undefined : daily[hover];
  const total = daily.reduce((sum, day) => sum + day.views, 0);
  return (
    <section className="brim-stats__card">
      <header className="brim-stats__card-head">
        <h3>{label}</h3>
        <span className="brim-stats__readout" aria-live="polite">
          {shown ? (
            <>
              {shortDate(shown.date, true)} · <strong>{whole.format(shown.views)}</strong>{" "}
              {shown.views === 1 ? "view" : "views"}
            </>
          ) : (
            <>
              <strong>{whole.format(total)}</strong> in all
            </>
          )}
        </span>
      </header>
      <svg
        className="brim-stats__chart"
        viewBox={`0 0 ${width} ${height}`}
        preserveAspectRatio="none"
        role="img"
        aria-label={`${label}: ${whole.format(total)} views from ${shortDate(daily[0]?.date ?? "")} to ${shortDate(daily.at(-1)?.date ?? "")}`}
        onMouseLeave={() => setHover(null)}
        onMouseMove={(event) => {
          const box = event.currentTarget.getBoundingClientRect();
          const at = Math.round(((event.clientX - box.left) / box.width) * (daily.length - 1));
          setHover(Math.min(daily.length - 1, Math.max(0, at)));
        }}
      >
        <defs>
          <linearGradient id={gradient} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="currentColor" stopOpacity="0.22" />
            <stop offset="100%" stopColor="currentColor" stopOpacity="0" />
          </linearGradient>
        </defs>
        <polygon points={`0,${height} ${line} ${width},${height}`} fill={`url(#${gradient})`} />
        <polyline points={line} className="brim-stats__chart-line" />
        {hover !== null && <line className="brim-stats__chart-cursor" x1={x(hover)} x2={x(hover)} y1={0} y2={height} />}
      </svg>
      <div className="brim-stats__axis" aria-hidden="true">
        <span>{shortDate(daily[0]?.date ?? "")}</span>
        <span>{shortDate(daily.at(-1)?.date ?? "")}</span>
      </div>
    </section>
  );
}

/** A list of names with their numbers, each on a bar as long as its share of the first. */
function Ranking({
  title,
  rows,
  unit,
}: {
  title: string;
  rows: { key: string; name: string; note?: string; value: number; onOpen?: (() => void) | undefined }[];
  unit: string;
}) {
  if (rows.length === 0) return null;
  const top = Math.max(1, ...rows.map((row) => row.value));
  return (
    <section className="brim-stats__card">
      <header className="brim-stats__card-head">
        <h3>{title}</h3>
        <span className="brim-stats__readout">{unit}</span>
      </header>
      <ol className="brim-stats__ranking">
        {rows.map((row) => {
          const content = (
            <>
              <span className="brim-stats__bar" style={{ width: `${Math.max(2, (row.value / top) * 100)}%` }} />
              <span className="brim-stats__name">
                {row.name}
                {row.note && <code>{row.note}</code>}
              </span>
              <span className="brim-stats__value">{whole.format(row.value)}</span>
            </>
          );
          return (
            <li key={row.key}>
              {row.onOpen ? (
                <button type="button" className="brim-stats__row" title="Open this page" onClick={row.onOpen}>
                  {content}
                </button>
              ) : (
                <div className="brim-stats__row">{content}</div>
              )}
            </li>
          );
        })}
      </ol>
    </section>
  );
}

/**
 * The site's visitor statistics, from its analytics (Google Analytics): this page, the whole site, each day, the most
 * seen pages and where visitors came from. Only what has data is shown.
 */
export function StatsPanel({
  path,
  pageName,
  onOpenPage,
  onClose,
}: {
  /** The page being edited. */
  path: string;
  /** What a page is called in the editor (`/about` → "About"). */
  pageName: (path: string) => string;
  onOpenPage: (path: string) => void;
  onClose: () => void;
}) {
  const [days, setDays] = useState<StatsDays>(30);
  const [site, setSite] = useState<SiteStats | null | undefined>(undefined);
  const [page, setPage] = useState<PageStats | null>(null);
  const [source, setSource] = useState<string | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let current = true;
    setError("");
    setSite(undefined);
    Promise.all([api.siteStats(days), api.pageStats(path, days).catch(() => ({ source: null, stats: null }))]).then(
      ([siteAnswer, pageAnswer]) => {
        if (!current) return;
        setSource(siteAnswer.source);
        setSite(siteAnswer.stats);
        setPage(pageAnswer.stats);
      },
      (failure: unknown) => {
        if (!current) return;
        setSite(null);
        setError(failure instanceof Error ? failure.message : String(failure));
      },
    );
    return () => {
      current = false;
    };
  }, [days, path]);

  const visitorsLabel = (count: number) => (count === 1 ? "visitor" : "visitors");

  return (
    <Sidebar title="Statistics" onClose={onClose}>
      <div className="cb-view-toggle brim-stats__range" role="group" aria-label="Period">
        {RANGES.map((range) => (
          <button
            key={range.days}
            type="button"
            className="brim-stats__period"
            aria-pressed={days === range.days}
            onClick={() => setDays(range.days)}
          >
            {range.label}
          </button>
        ))}
      </div>
      {error && (
        <p className="field-error" role="alert">
          {error}
        </p>
      )}
      {site === undefined && !error && <div className="brim-stats__loading" aria-label="Loading statistics" />}
      {site === null && !error && <p className="brim-sidebar-note">No visits recorded in the last {days} days yet.</p>}
      {site && (
        <div className="brim-stats">
          {page && (
            <section className="brim-stats__card brim-stats__page">
              <header className="brim-stats__card-head">
                <h3>This page</h3>
                <code>{path}</code>
              </header>
              <div className="brim-stats__figure">
                <span className="brim-stats__number">{whole.format(page.views)}</span>
                <span className="brim-stats__unit">{page.views === 1 ? "view" : "views"}</span>
                <Trend now={page.views} before={page.previousViews} days={days} />
                <Sparkline values={page.daily.map((day) => day.views)} width={88} height={28} />
              </div>
              <p className="brim-stats__sub">
                {whole.format(page.visitors)} {visitorsLabel(page.visitors)}
              </p>
            </section>
          )}
          <div className="brim-stats__kpis">
            <section className="brim-stats__card">
              <h3>Visitors</h3>
              <span className="brim-stats__number">{compactNumber(site.visitors)}</span>
              <Trend now={site.visitors} before={site.previousVisitors} days={days} />
            </section>
            <section className="brim-stats__card">
              <h3>Page views</h3>
              <span className="brim-stats__number">{compactNumber(site.views)}</span>
              <Trend now={site.views} before={site.previousViews} days={days} />
            </section>
          </div>
          <DailyChart daily={site.daily} label="Page views per day" />
          <Ranking
            title="Top pages"
            unit="views"
            rows={site.topPages.map((top) => ({
              key: top.path,
              name: pageName(top.path),
              note: top.path,
              value: top.views,
              onOpen: top.path === path ? undefined : () => onOpenPage(top.path),
            }))}
          />
          <Ranking
            title="Where visitors come from"
            unit="visits"
            rows={site.sources.map((entry) => ({ key: entry.name, name: entry.name, value: entry.visits }))}
          />
        </div>
      )}
      {source && site !== undefined && (
        <p className="brim-sidebar-note brim-stats__source">From {source} · refreshed every few minutes.</p>
      )}
    </Sidebar>
  );
}
