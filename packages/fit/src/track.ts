import { SPORT_PROFILES } from "./sports.js";
import type { ActivityInput, MvpSport, RouteInput, TrackPoint } from "./types.js";

const EARTH_RADIUS_M = 6_371_000;
const DEG_TO_RAD = Math.PI / 180;
const RAD_TO_DEG = 180 / Math.PI;

/** Mulberry32 — deterministic PRNG from a 32-bit seed. */
export function createRng(seed: number): () => number {
  let t = seed >>> 0;
  return () => {
    t += 0x6d2b79f5;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

export function hashSeed(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function toDate(value: string | number | Date): Date {
  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) {
      throw new Error("Invalid Date");
    }
    return value;
  }
  if (typeof value === "number") {
    const d = new Date(value);
    if (Number.isNaN(d.getTime())) {
      throw new Error(`Invalid timestamp: ${value}`);
    }
    return d;
  }
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) {
    throw new Error(`Invalid time string: ${value}`);
  }
  return d;
}

function destinationPoint(
  lat: number,
  lon: number,
  bearingDeg: number,
  distanceM: number,
): { lat: number; lon: number } {
  const δ = distanceM / EARTH_RADIUS_M;
  const θ = bearingDeg * DEG_TO_RAD;
  const φ1 = lat * DEG_TO_RAD;
  const λ1 = lon * DEG_TO_RAD;
  const sinφ1 = Math.sin(φ1);
  const cosφ1 = Math.cos(φ1);
  const sinδ = Math.sin(δ);
  const cosδ = Math.cos(δ);
  const sinφ2 = sinφ1 * cosδ + cosφ1 * sinδ * Math.cos(θ);
  const φ2 = Math.asin(sinφ2);
  const λ2 =
    λ1 + Math.atan2(Math.sin(θ) * sinδ * cosφ1, cosδ - sinφ1 * sinφ2);
  return { lat: φ2 * RAD_TO_DEG, lon: ((λ2 * RAD_TO_DEG + 540) % 360) - 180 };
}

function haversineM(a: TrackPoint, b: TrackPoint): number {
  const φ1 = a.lat * DEG_TO_RAD;
  const φ2 = b.lat * DEG_TO_RAD;
  const Δφ = (b.lat - a.lat) * DEG_TO_RAD;
  const Δλ = (b.lon - a.lon) * DEG_TO_RAD;
  const s =
    Math.sin(Δφ / 2) ** 2 +
    Math.cos(φ1) * Math.cos(φ2) * Math.sin(Δλ / 2) ** 2;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.sqrt(s));
}

export interface ResolvedPoint {
  timestamp: Date;
  lat: number;
  lon: number;
  elevationM: number;
  speedMps: number;
  heartRateBpm: number;
  distanceM: number;
  cadenceRpm?: number;
  powerW?: number;
}

export interface ResolvedTrack {
  points: ResolvedPoint[];
  distanceM: number;
  elevationGainM: number;
  durationSec: number;
  startTime: Date;
  endTime: Date;
}

function synthesizePoints(
  sport: MvpSport,
  route: RouteInput,
  startTime: Date,
  seed: number,
): TrackPoint[] {
  const profile = SPORT_PROFILES[sport];
  const distanceM = route.distanceM ?? profile.defaultDistanceM;
  const durationSec = route.durationSec ?? profile.defaultDurationSec;
  const elevationGainM = route.elevationGainM ?? profile.defaultElevationGainM;
  const interval = Math.max(1, route.sampleIntervalSec ?? 1);
  const startLat = route.startLat ?? 45.9237; // Chamonix-ish default
  const startLon = route.startLon ?? 6.8694;
  const rng = createRng(seed);
  const n = Math.max(2, Math.floor(durationSec / interval) + 1);
  const stepM = distanceM / (n - 1);
  const points: TrackPoint[] = [];

  let lat = startLat;
  let lon = startLon;
  let bearing = rng() * 360;
  let elev = 800 + rng() * 400;
  let dist = 0;

  for (let i = 0; i < n; i++) {
    const t = i / (n - 1);
    // Smooth climb then partial descent for a trail-like profile.
    const climbPhase = Math.sin(Math.PI * Math.min(1, t * 1.15));
    elev = 800 + elevationGainM * climbPhase + (rng() - 0.5) * 2;

    const wobble = (rng() - 0.5) * 18;
    bearing = (bearing + wobble + 360) % 360;
    if (i > 0) {
      const moved = destinationPoint(lat, lon, bearing, stepM);
      lat = moved.lat;
      lon = moved.lon;
      dist += stepM;
    }

    const speedNoise = 1 + (rng() - 0.5) * 0.12;
    const gradeFactor = 1 - climbPhase * 0.25;
    const speedMps = Math.max(0.3, profile.typicalSpeedMps * speedNoise * gradeFactor);
    const phase = (i / Math.max(1, n)) * Math.PI * 2;

    points.push({
      timestamp: new Date(startTime.getTime() + i * interval * 1000),
      lat,
      lon,
      elevationM: elev,
      speedMps,
      distanceM: dist,
      heartRateBpm: Math.round(
        profile.hrBase + profile.hrAmplitude * Math.sin(phase) + (rng() - 0.5) * 4,
      ),
      cadenceRpm: profile.includeCadence
        ? Math.round(
            profile.cadenceBase +
              profile.cadenceAmplitude * Math.sin(phase * 1.3) +
              (rng() - 0.5) * 3,
          )
        : undefined,
      powerW: profile.includePower
        ? Math.round(
            profile.powerBase +
              profile.powerAmplitude * Math.sin(phase * 0.7) +
              (rng() - 0.5) * 15,
          )
        : undefined,
    });
  }

  return points;
}

function normalizeProvidedPoints(
  sport: MvpSport,
  points: TrackPoint[],
  startTime: Date,
  sampleIntervalSec: number,
): ResolvedPoint[] {
  const profile = SPORT_PROFILES[sport];
  if (points.length < 2) {
    throw new Error("route.points must contain at least 2 samples");
  }

  const out: ResolvedPoint[] = [];
  let dist = 0;
  let prev: TrackPoint | null = null;

  for (let i = 0; i < points.length; i++) {
    const p = points[i]!;
    const ts =
      p.timestamp !== undefined
        ? toDate(p.timestamp)
        : new Date(startTime.getTime() + i * sampleIntervalSec * 1000);

    if (prev) {
      dist += p.distanceM !== undefined ? Math.max(0, p.distanceM - (prev.distanceM ?? dist)) : haversineM(prev, p);
      if (p.distanceM !== undefined) {
        dist = p.distanceM;
      }
    } else if (p.distanceM !== undefined) {
      dist = p.distanceM;
    }

    const speed =
      p.speedMps ??
      (prev
        ? haversineM(prev, p) /
          Math.max(1, (ts.getTime() - toDate(prev.timestamp ?? startTime).getTime()) / 1000)
        : profile.typicalSpeedMps);

    const phase = (i / Math.max(1, points.length - 1)) * Math.PI * 2;
    out.push({
      timestamp: ts,
      lat: p.lat,
      lon: p.lon,
      elevationM: p.elevationM ?? 500,
      speedMps: Math.max(0, speed),
      heartRateBpm:
        p.heartRateBpm ??
        Math.round(profile.hrBase + profile.hrAmplitude * Math.sin(phase)),
      cadenceRpm:
        p.cadenceRpm ??
        (profile.includeCadence
          ? Math.round(profile.cadenceBase + profile.cadenceAmplitude * Math.sin(phase))
          : undefined),
      powerW:
        p.powerW ??
        (profile.includePower
          ? Math.round(profile.powerBase + profile.powerAmplitude * Math.sin(phase))
          : undefined),
      distanceM: dist,
    });
    prev = { ...p, timestamp: ts, distanceM: dist };
  }

  return out;
}

function elevationGainOf(points: { elevationM: number }[]): number {
  let gain = 0;
  for (let i = 1; i < points.length; i++) {
    const d = points[i]!.elevationM - points[i - 1]!.elevationM;
    if (d > 0) gain += d;
  }
  return Math.round(gain);
}

/** Build a fully resolved track from activity input (provided points or synth). */
export function resolveTrack(input: ActivityInput): ResolvedTrack {
  const startTime = toDate(input.startTime);
  const seed = input.seed ?? hashSeed(input.activityId);
  const interval = Math.max(1, input.route.sampleIntervalSec ?? 1);

  const raw =
    input.route.points && input.route.points.length > 0
      ? input.route.points
      : synthesizePoints(input.sport, input.route, startTime, seed);

  const points = normalizeProvidedPoints(input.sport, raw, startTime, interval);
  const first = points[0]!;
  const last = points[points.length - 1]!;
  const durationSec = Math.max(
    1,
    Math.round((last.timestamp.getTime() - first.timestamp.getTime()) / 1000),
  );

  return {
    points,
    distanceM: last.distanceM,
    elevationGainM: elevationGainOf(points),
    durationSec,
    startTime: first.timestamp,
    endTime: last.timestamp,
  };
}
