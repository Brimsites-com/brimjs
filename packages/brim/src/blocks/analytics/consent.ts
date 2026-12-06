/** A visitor's choice about statistics, kept in their browser. */
export interface ConsentChoice {
  statistics: boolean;
  /** Whether it also covered measuring the site's ads, on a site that asks for it. */
  advertising: boolean;
  /** When it was made, in milliseconds. */
  at: number;
}

export const CONSENT_KEY = "brim-consent";
/** A choice is asked again after this long. */
export const CONSENT_MAX_AGE = 180 * 24 * 60 * 60 * 1000;

/** The choice as it was stored, or `null` when there is none, it is too old or it cannot be read. */
export function readChoice(raw: string | null, now: number): ConsentChoice | null {
  try {
    const value = JSON.parse(raw ?? "null") as Partial<ConsentChoice> | null;
    if (typeof value?.statistics !== "boolean" || typeof value.at !== "number") return null;
    if (value.at > now || now - value.at >= CONSENT_MAX_AGE) return null;
    return { statistics: value.statistics, advertising: value.advertising === true, at: value.at };
  } catch {
    return null;
  }
}

/**
 * Whether the visitor is asked (again): when they never chose, or when they accepted statistics before the site also
 * measured its ads, which they have not been asked about.
 */
export function asks(made: ConsentChoice | null, advertising: boolean): boolean {
  return made === null || (advertising && made.statistics && !made.advertising);
}

/**
 * What Google's consent mode is told. Ads are measured (`ad_storage`, `ad_user_data`) only on a site that asks and
 * for a visitor who accepted that; nothing is ever used to personalise ads.
 */
export function consentState(statistics: boolean, advertising: boolean): Record<string, "granted" | "denied"> {
  const ads = statistics && advertising ? "granted" : "denied";
  return {
    ad_storage: ads,
    ad_user_data: ads,
    ad_personalization: "denied",
    analytics_storage: statistics ? "granted" : "denied",
  };
}

/** The cookies the Google tag keeps: `_ga` and one `_ga_<id>` per measurement id, and `_gcl_…` for ad clicks. */
export function isStatisticsCookie(name: string): boolean {
  return name === "_ga" || name.startsWith("_ga_") || name.startsWith("_gcl_");
}

/**
 * What deletes a cookie of this host name wherever it was set: on the host name alone, on the host name as a domain and
 * on every domain above it. A cookie is only deleted with the domain it was set with, and that cannot be read back
 * everywhere. A domain the browser does not accept (a public suffix) changes nothing.
 */
export function deletions(name: string, host: string): string[] {
  const labels = host.split(".");
  const isAddress = host.includes(":") || /^[\d.]+$/.test(host);
  const domains = isAddress ? [] : labels.slice(0, -1).map((_, i) => labels.slice(i).join("."));
  return ["", ...domains.map((domain) => `; Domain=${domain}`)].map((domain) => `${name}=; Max-Age=0; Path=/${domain}`);
}

/**
 * A Google Analytics 4 measurement id (`G-XXXXXXXXXX`), or `undefined` when it is empty. Anything else is refused:
 * it goes into the page and into the address of a script.
 */
export function measurementId(value: string | undefined): string | undefined {
  const id = value?.trim().toUpperCase();
  if (!id) return undefined;
  if (!/^G-[A-Z0-9]{4,20}$/.test(id)) {
    throw new Error(`BRIM_GOOGLE_ANALYTICS_ID "${value?.trim()}" must be a measurement id, like G-XXXXXXXXXX.`);
  }
  return id;
}

/**
 * Whether this page counts in visitor statistics: never on the dev server, and for whoever is signed in to the editor
 * only when the site asks for it (`brim({ analytics: { countSignedIn: true } })`).
 */
export function countsVisit(page: {
  mode: "dev" | "server" | "static";
  editing: boolean;
  countSignedIn: boolean;
}): boolean {
  if (page.mode === "dev") return false;
  return !page.editing || page.countSignedIn;
}
