import type { PageStats, SiteStats, StatsDays, StatsSource } from "./source.ts";

/** Numbers are kept this long: statistics move slowly, and every question to the source costs quota and time. */
export const STATS_FRESH_MS = 10 * 60_000;
/** A source that failed is asked again after this, not on every page the owner opens. */
export const STATS_FAILED_MS = 60_000;
const MAX_ENTRIES = 500;

interface Entry {
  until: number;
  value: Promise<unknown>;
}

/**
 * A stats source whose answers are kept for some minutes, shared by everyone signed in to the site. Questions asked
 * while the same one is on its way wait for its answer instead of asking again. A failure is kept for a minute.
 */
export class CachedStatsSource implements StatsSource {
  readonly #source: StatsSource;
  readonly #now: () => number;
  readonly #entries = new Map<string, Entry>();

  constructor(source: StatsSource, now: () => number = Date.now) {
    this.#source = source;
    this.#now = now;
  }

  get name(): string {
    return this.#source.name;
  }

  page(path: string, days: StatsDays): Promise<PageStats | null> {
    return this.#kept(`page ${days} ${path}`, () => this.#source.page(path, days));
  }

  site(days: StatsDays): Promise<SiteStats | null> {
    return this.#kept(`site ${days}`, () => this.#source.site(days));
  }

  #kept<T>(key: string, load: () => Promise<T>): Promise<T> {
    const now = this.#now();
    const kept = this.#entries.get(key);
    if (kept && kept.until > now) return kept.value as Promise<T>;
    this.#entries.delete(key);
    // Kept while it is on its way, so questions asked meanwhile share it; how long it stays is set once it answers.
    const entry: Entry = { until: Number.POSITIVE_INFINITY, value: Promise.resolve() };
    const value = load().then(
      (answer) => {
        entry.until = this.#now() + STATS_FRESH_MS;
        return answer;
      },
      (failure: unknown) => {
        entry.until = this.#now() + STATS_FAILED_MS;
        throw failure;
      },
    );
    // Nobody may be waiting on a kept failure; it is not an unhandled rejection.
    value.catch(() => undefined);
    entry.value = value;
    this.#entries.set(key, entry);
    if (this.#entries.size > MAX_ENTRIES) {
      const oldest = this.#entries.keys().next().value;
      if (oldest !== undefined) this.#entries.delete(oldest);
    }
    return value;
  }
}
