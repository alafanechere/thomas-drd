/** MVP sports from Fake Athlete spec. */
export type MvpSport = "trail" | "running" | "hiking" | "cycling";

/** One GPS sample; sensors optional (synthesized when omitted). */
export interface TrackPoint {
  /** Unix ms or ISO-8601; if omitted, spaced from activity start. */
  timestamp?: string | number | Date;
  /** WGS84 degrees. */
  lat: number;
  /** WGS84 degrees. */
  lon: number;
  /** Meters above sea level. */
  elevationM?: number;
  /** m/s */
  speedMps?: number;
  /** bpm */
  heartRateBpm?: number;
  /** rpm (bike) or spm (run) */
  cadenceRpm?: number;
  /** Watts (cycling). */
  powerW?: number;
  /** Meters from start. */
  distanceM?: number;
}

/** Explicit track or generation params for a synthetic route. */
export interface RouteInput {
  /** Full track; when set, distance/duration/start are derived if missing. */
  points?: TrackPoint[];
  /** Route start (required when synthesizing). */
  startLat?: number;
  startLon?: number;
  /** Total distance meters (synth). Default by sport. */
  distanceM?: number;
  /** Moving duration seconds (synth). Default by sport. */
  durationSec?: number;
  /** Net climb meters (synth). */
  elevationGainM?: number;
  /** Sample interval seconds. Default 1. */
  sampleIntervalSec?: number;
}

export interface ActivityInput {
  /** Stable id used as folder name under timeline/activities/. */
  activityId: string;
  sport: MvpSport;
  /** Activity start (ISO-8601, Date, or unix ms). */
  startTime: string | number | Date;
  title: string;
  route: RouteInput;
  /** Optional life-event tag for meta companion. */
  lifeEvent?: string | null;
  /** Photo refs or relative paths for meta companion. */
  photoRefs?: string[];
  /** Seed for deterministic synth (default from activityId). */
  seed?: number;
}

/** Companion index — derived, not a substitute for the FIT. */
export interface ActivityMeta {
  activityId: string;
  sport: MvpSport;
  title: string;
  startTime: string;
  endTime: string;
  durationSec: number;
  distanceM: number;
  elevationGainM: number;
  avgHeartRateBpm: number | null;
  avgCadenceRpm: number | null;
  avgPowerW: number | null;
  fitFile: "activity.fit";
  lifeEvent: string | null;
  photoRefs: string[];
  bounds: {
    minLat: number;
    maxLat: number;
    minLon: number;
    maxLon: number;
  };
}

export interface WriteResult {
  activityDir: string;
  fitPath: string;
  metaPath: string;
  meta: ActivityMeta;
}
