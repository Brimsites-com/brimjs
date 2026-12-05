import type { StatsConfig } from "../config.ts";
import { GoogleAnalyticsSource } from "./ga4.ts";
import type { StatsSource } from "./source.ts";

export { CachedStatsSource } from "./cache.ts";
export { GoogleAnalyticsSource, type GoogleAnalyticsConfig } from "./ga4.ts";
export * from "./source.ts";

/** The source the site's config and environment name (`resolveStats`), or `undefined` when none is set up. */
export function statsSource(config: StatsConfig | undefined): StatsSource | undefined {
  return config?.googleAnalytics ? new GoogleAnalyticsSource(config.googleAnalytics) : undefined;
}
