/**
 * Shared State / Athlete Workspace types — Fake Athlete spec §4.
 * Athlete Identity is user-authored; never copied from Reference Profile.
 */

/** MVP sports (spec §13). */
export const MVP_SPORTS = ["trail", "running", "hiking", "cycling"] as const;
export type MvpSport = (typeof MVP_SPORTS)[number];

export type LifeEventKind = "injury" | "vacation" | "illness" | (string & {});

/** `identity.json` — Athlete Identity (user-authored). */
export interface AthleteIdentity {
  name: string;
  /** Relative path under `assets/` (e.g. `identity-photo.jpg`). */
  photo?: string;
  bio?: string;
  locale?: "fr" | "en";
  [key: string]: unknown;
}

/** `present-cursor.json` */
export interface PresentCursor {
  /** Editable “today” as `YYYY-MM-DD`. */
  date: string;
}

/** `reference/profile-meta.json` */
export interface ProfileMeta {
  /** Public Reference Profile URL (e.g. Strava). */
  url: string;
  /** ISO timestamp of last scrape. */
  scrapedAt?: string;
  sportsDetected?: string[];
  zones?: string[];
  [key: string]: unknown;
}

/** One row in `reference/activity-archive/activities.json`. */
export interface ArchiveActivity {
  id: string;
  sport: string;
  date: string;
  distanceM?: number;
  durationS?: number;
  elevationGainM?: number;
  paceSecPerKm?: number;
  speedMps?: number;
  geoZone?: string;
  routeHints?: string[];
  [key: string]: unknown;
}

/** `reference/activity-archive/summary.json` */
export interface ArchiveSummary {
  activityCount?: number;
  volumeBySport?: Partial<Record<string, { distanceM?: number; durationS?: number }>>;
  frequencyPerWeek?: number;
  avgPaceBySport?: Partial<Record<string, number>>;
  [key: string]: unknown;
}

/** `timeline/activities/<activity-id>/meta.json` */
export interface TimelineActivityMeta {
  sport: MvpSport | string;
  /** ISO start datetime. */
  start: string;
  title: string;
  /** Optional Life Event id or kind linked to this activity. */
  lifeEvent?: string;
  /** Paths relative to the activity `photos/` dir or workspace assets. */
  photoRefs?: string[];
  [key: string]: unknown;
}

/** Entry in `timeline/life-events.json`. */
export interface LifeEvent {
  id: string;
  kind: LifeEventKind;
  /** Inclusive start `YYYY-MM-DD`. */
  start: string;
  /** Inclusive end `YYYY-MM-DD`. */
  end: string;
  note?: string;
  [key: string]: unknown;
}

/** Relative paths under `athletes/<athlete-id>/` (spec §4). */
export interface AthleteLayoutPaths {
  root: string;
  identity: string;
  presentCursor: string;
  goalsCurrent: string;
  goalsHistory: string;
  profileMeta: string;
  activityArchive: string;
  activitiesJson: string;
  summaryJson: string;
  coachPlan: string;
  coachNotes: string;
  timelineActivities: string;
  lifeEvents: string;
  assets: string;
}

export interface AthleteWorkspaceInfo {
  /** Absolute or caller-relative path to the Shared State workspace root. */
  workspaceRoot: string;
  athleteIds: string[];
}
