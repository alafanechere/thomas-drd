import { coerceDistanceM, coerceDurationS, coerceElevationM } from "./coerce.js";

export interface NormalizedActivityStub {
  id: string;
  name?: string;
  type?: string;
  start_date_local?: string;
  start_date_local_raw?: number;
  distance?: number;
  moving_time?: number;
  elevGain?: number;
  location_city?: string;
  map?: unknown;
  deviceName?: string;
  _sourceHint?: string;
  _needsEnrich?: boolean;
  sourceUrl?: string;
  interval?: string;
  [key: string]: unknown;
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

export function normalizeActivityPayload(raw: unknown): NormalizedActivityStub | null {
  if (!raw || typeof raw !== "object") return null;
  const base = raw as Record<string, unknown>;
  // Feed entries wrap the activity: { activity: {...}, ... }
  const nested = asRecord(base.activity);
  const payload: Record<string, unknown> = nested ? { ...base, ...nested } : base;

  const id =
    payload.id != null
      ? String(payload.id)
      : payload.activityId != null
        ? String(payload.activityId)
        : payload.activity_id != null
          ? String(payload.activity_id)
          : null;
  if (!id || !/^\d+$/.test(id)) return null;

  const start =
    payload.start_date_local ??
    payload.startDateLocal ??
    payload.startLocal ??
    payload.start_date ??
    payload.startDate ??
    payload.start_time ??
    payload.date ??
    "";

  const stats = asRecord(payload.stats);
  const activityKind = asRecord(payload.activityKind);

  return {
    id,
    name: (payload.name ?? payload.title) as string | undefined,
    type: (activityKind?.sportType ??
      payload.sport_type ??
      payload.sportType ??
      payload.detailedType ??
      payload.type ??
      payload.activity_type_display_name ??
      payload.activityType) as string | undefined,
    start_date_local: typeof start === "string" ? start : undefined,
    start_date_local_raw:
      typeof payload.start_date_local_raw === "number"
        ? payload.start_date_local_raw
        : undefined,
    distance:
      coerceDistanceM(payload.distance) ??
      coerceDistanceM(payload.distanceMeters) ??
      coerceDistanceM(payload.distance_raw) ??
      coerceDistanceM(stats?.distance),
    moving_time:
      coerceDurationS(payload.movingTime) ??
      coerceDurationS(payload.moving_time) ??
      coerceDurationS(payload.moving_time_raw) ??
      coerceDurationS(payload.elapsedTime) ??
      coerceDurationS(payload.elapsed_time) ??
      coerceDurationS(payload.time) ??
      coerceDurationS(stats?.movingTime) ??
      coerceDurationS(stats?.time),
    elevGain:
      coerceElevationM(payload.elevGain) ??
      coerceElevationM(payload.elevationGain) ??
      coerceElevationM(payload.total_elevation_gain) ??
      coerceElevationM(payload.elevation) ??
      coerceElevationM(payload.elevation_gain_raw) ??
      coerceElevationM(stats?.elevation) ??
      coerceElevationM(stats?.elevGain),
    location_city: (payload.locationCity ??
      payload.location_city ??
      payload.city ??
      (typeof payload.location === "string" ? payload.location : undefined)) as
      | string
      | undefined,
    map: payload.map,
    deviceName: (payload.deviceName ?? payload.device_name) as string | undefined,
    _sourceHint: payload._sourceHint as string | undefined,
  };
}

export function looksLikeActivityNode(node: unknown): boolean {
  if (!node || typeof node !== "object") return false;
  const n = node as Record<string, unknown>;
  const id = n.id ?? n.activityId ?? n.activity_id;
  if (id == null || !/^\d+$/.test(String(id))) return false;
  return Boolean(
    n.name ||
      n.title ||
      n.activityKind ||
      n.sport_type ||
      n.sportType ||
      n.type ||
      n.detailedType ||
      n.distance != null ||
      n.start_date ||
      n.startDate ||
      n.start_date_local ||
      n.startDateLocal,
  );
}

/** Depth-limited walk for nested activity-like objects (Next props / react props). */
export function walkForActivities(node: unknown, out: unknown[], depth = 0): void {
  if (!node || depth > 12) return;
  if (Array.isArray(node)) {
    for (const item of node) walkForActivities(item, out, depth + 1);
    return;
  }
  if (typeof node !== "object") return;

  if (looksLikeActivityNode(node)) {
    out.push(node);
  }

  for (const key of Object.keys(node as object)) {
    if (key === "athlete" || key === "currentAthlete" || key === "viewer") continue;
    walkForActivities((node as Record<string, unknown>)[key], out, depth + 1);
  }
}
