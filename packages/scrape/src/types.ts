/**
 * Output shapes aligned with `@thomas-drd/shared-state` Reference Profile files.
 * Scrape writes only under `reference/` (never identity / timeline).
 */

export const MVP_SPORTS = ["trail", "running", "hiking", "cycling"] as const;
export type MvpSport = (typeof MVP_SPORTS)[number];

/** `reference/profile-meta.json` */
export interface ProfileMeta {
  /** Public Reference Profile URL (e.g. Strava). */
  url: string;
  /** ISO timestamp of last scrape. */
  scrapedAt: string;
  sportsDetected: string[];
  zones: string[];
  /** Strava athlete id when parsed from the URL / page. */
  sourceAthleteId?: string;
  /** Display name seen on the public page — reference only, not Athlete Identity. */
  sourceDisplayName?: string;
  /** How the archive was produced. */
  scrapeMode?: "live" | "fixture" | "live+activities" | "live+session";
  scraperVersion?: string;
  notes?: string;
  [key: string]: unknown;
}

/** One row in `reference/activity-archive/activities.json` (bare JSON array). */
export interface ArchiveActivity {
  id: string;
  sport: string;
  /** `YYYY-MM-DD` */
  date: string;
  title?: string;
  distanceM?: number;
  durationS?: number;
  elevationGainM?: number;
  paceSecPerKm?: number;
  speedMps?: number;
  geoZone?: string;
  routeHints?: string[];
  sourceUrl?: string;
  [key: string]: unknown;
}

/** `reference/activity-archive/summary.json` */
export interface ArchiveSummary {
  activityCount: number;
  volumeBySport: Partial<
    Record<string, { distanceM?: number; durationS?: number; elevationGainM?: number; count?: number }>
  >;
  frequencyPerWeek: number;
  avgPaceBySport: Partial<Record<string, number>>;
  dateRange?: { from: string | null; to: string | null };
  mvpSportsPresent?: MvpSport[];
  zones?: string[];
  [key: string]: unknown;
}

export interface ScrapeResult {
  profileMeta: ProfileMeta;
  activities: ArchiveActivity[];
  summary: ArchiveSummary;
}

export interface WriteReferenceOptions {
  /** Absolute path to `athletes/<id>/` (athlete root, not workspace root). */
  athleteDir: string;
  result: ScrapeResult;
}
