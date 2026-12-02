export const SCRAPER_VERSION = "0.1.0-chrome-cdp";

/** Default / hard caps — keep scrapes bounded. */
export const DEFAULT_MAX_ACTIVITIES = 2000;
export const HARD_MAX_ACTIVITIES = 2000;
/** Walk at most this many weeks back (~10 years). */
export const MAX_WEEK_INTERVALS = 520;
/** Stop after this many consecutive empty weeks. */
export const MAX_EMPTY_WEEKS = 8;
