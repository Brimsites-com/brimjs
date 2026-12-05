/**
 * Visitor statistics the owner reads in the editor: how often a page was seen, and how the whole site is doing.
 *
 * Brim does not count visitors itself. A *stats source* reads the numbers from wherever the site already measures
 * them (Google Analytics today, see `ga4.ts`) and answers in the shapes below; the editor and the "Edit this page"
 * button only ever see these shapes, through `/admin/api/stats/…`. Another service (Plausible, Matomo, a host's own
 * counter) becomes a source by implementing `StatsSource`.
 */

/** The periods the editor asks for, counted back from today (today included). */
export const STATS_DAYS = [7, 30, 90] as const;
export type StatsDays = (typeof STATS_DAYS)[number];

/** One day of a period, oldest first. `date` is `YYYY-MM-DD`; a day without visits is there with zeros. */
export interface DailyCount {
  date: string;
  views: number;
  visitors: number;
}

/** One page of the site, as seen over a period. */
export interface PageStats {
  path: string;
  days: StatsDays;
  views: number;
  visitors: number;
  /** Views over the same number of days just before, for the trend. */
  previousViews: number;
  daily: DailyCount[];
}

/** The whole site over a period. */
export interface SiteStats {
  days: StatsDays;
  visitors: number;
  views: number;
  previousVisitors: number;
  previousViews: number;
  daily: DailyCount[];
  /** The most seen pages, most seen first. */
  topPages: { path: string; views: number }[];
  /** Where visits came from (search, social, direct…), most first. */
  sources: { name: string; visits: number }[];
}

export interface StatsSource {
  /** Who the numbers come from, shown under them: "Google Analytics". */
  readonly name: string;
  /** `null` when the source has nothing for this page in the period: the editor then shows nothing. */
  page(path: string, days: StatsDays): Promise<PageStats | null>;
  /** `null` when the site had no visits in the period. */
  site(days: StatsDays): Promise<SiteStats | null>;
}

/** The days of a period ending today (UTC), oldest first, as `YYYY-MM-DD`. */
export function periodDates(days: number, today: Date = new Date()): string[] {
  const end = Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate());
  return Array.from({ length: days }, (_, index) =>
    new Date(end - (days - 1 - index) * 86_400_000).toISOString().slice(0, 10),
  );
}

/**
 * The counts a source gave for some days, on every day of the period: a source leaves out days nobody came. The period
 * ends on the later of today and the last day the source named, so a source a timezone ahead loses no day.
 */
export function fillDays(
  counts: Map<string, Omit<DailyCount, "date">>,
  days: number,
  today = new Date(),
): DailyCount[] {
  const last = [...counts.keys()].sort().at(-1);
  const end = last && last > today.toISOString().slice(0, 10) ? new Date(`${last}T00:00:00Z`) : today;
  return periodDates(days, end).map((date) => ({ date, views: 0, visitors: 0, ...counts.get(date) }));
}
