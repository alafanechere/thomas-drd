import { normalizeSport } from "@thomas-drd/scrape";
import type { ArchiveActivity } from "@thomas-drd/scrape";
import { approximateDateFromInterval } from "./weeks.js";
import type { NormalizedActivityStub } from "./normalize.js";

export function parseAthleteIdFromUrl(url: string): string | null {
  try {
    const u = new URL(url);
    if (!/(^|\.)strava\.com$/i.test(u.hostname)) return null;
    const m = u.pathname.match(/\/athletes\/(\d+)/i);
    return m?.[1] ?? null;
  } catch {
    return null;
  }
}

export function parseActivityIdFromUrl(url: string): string | null {
  try {
    const u = new URL(url);
    if (!/(^|\.)strava\.com$/i.test(u.hostname)) return null;
    const m = u.pathname.match(/\/activities\/(\d+)/i);
    return m?.[1] ?? null;
  } catch {
    return null;
  }
}

export function zonesFromAthlete(athlete: Record<string, unknown> | null | undefined): string[] {
  if (!athlete) return [];
  const loc = athlete.location;
  if (!loc) return [];
  if (typeof loc === "string") return [loc.trim()].filter(Boolean);
  const l = loc as Record<string, unknown>;
  return [...new Set([l.city, l.state, l.country].filter((p) => p && String(p).trim()).map(String))];
}

export function displayName(athlete: Record<string, unknown> | null | undefined): string | undefined {
  if (!athlete) return undefined;
  if (typeof athlete.name === "string" && athlete.name.trim()) return athlete.name.trim();
  const name = [athlete.firstName ?? athlete.firstname, athlete.lastName ?? athlete.lastname]
    .filter(Boolean)
    .join(" ")
    .trim();
  return name || undefined;
}

function mapPolyline(map: unknown): string | undefined {
  if (!map || typeof map !== "object") return undefined;
  const m = map as Record<string, unknown>;
  return (
    (typeof m.summary_polyline === "string" && m.summary_polyline) ||
    (typeof m.summaryPolyline === "string" && m.summaryPolyline) ||
    (typeof m.polyline === "string" && m.polyline) ||
    undefined
  );
}

export function activityFromStub(
  stub: NormalizedActivityStub,
  sourceUrl?: string,
): ArchiveActivity | null {
  const id = stub.id ? String(stub.id) : parseActivityIdFromUrl(sourceUrl ?? stub.sourceUrl ?? "");
  if (!id) return null;

  const url = sourceUrl ?? stub.sourceUrl ?? `https://www.strava.com/activities/${id}`;
  const start = stub.start_date_local ?? "";
  let date = String(start).slice(0, 10);

  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) && typeof stub.start_date_local_raw === "number") {
    date = new Date(stub.start_date_local_raw * 1000).toISOString().slice(0, 10);
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) && stub.interval) {
    date = approximateDateFromInterval(String(stub.interval)) ?? date;
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;

  const sport = normalizeSport(stub.type);
  const distanceM = typeof stub.distance === "number" ? stub.distance : undefined;
  const durationS = typeof stub.moving_time === "number" ? stub.moving_time : undefined;
  const elevationGainM = typeof stub.elevGain === "number" ? stub.elevGain : undefined;

  const paceSecPerKm =
    distanceM && durationS && distanceM > 0
      ? Math.round(durationS / (distanceM / 1000))
      : undefined;

  const speedMps =
    sport === "cycling" && distanceM && durationS && durationS > 0
      ? Math.round((distanceM / durationS) * 100) / 100
      : undefined;

  const activity: ArchiveActivity = {
    id: `strava-${id}`,
    sport,
    date,
    title: stub.name,
    sourceUrl: url,
  };
  if (distanceM !== undefined) activity.distanceM = distanceM;
  if (durationS !== undefined) activity.durationS = durationS;
  if (elevationGainM !== undefined) activity.elevationGainM = elevationGainM;
  if (paceSecPerKm !== undefined) activity.paceSecPerKm = paceSecPerKm;
  if (speedMps !== undefined) activity.speedMps = speedMps;
  if (stub.location_city) activity.geoZone = stub.location_city;

  const routeHints: string[] = [];
  if (mapPolyline(stub.map)) routeHints.push("has-map-polyline");
  if (stub.deviceName) routeHints.push(`device:${stub.deviceName}`);
  if (routeHints.length) activity.routeHints = routeHints;

  return activity;
}

export function stubToActivity(stub: NormalizedActivityStub): ArchiveActivity | null {
  return activityFromStub(stub);
}

export function mergeActivity(
  prev: ArchiveActivity | undefined,
  next: ArchiveActivity | undefined,
): ArchiveActivity | undefined {
  if (!prev) return next;
  if (!next) return prev;
  const merged: ArchiveActivity = { ...prev, ...next };
  for (const key of [
    "distanceM",
    "durationS",
    "elevationGainM",
    "paceSecPerKm",
    "speedMps",
    "geoZone",
    "title",
  ] as const) {
    if (merged[key] == null && prev[key] != null) {
      (merged as Record<string, unknown>)[key] = prev[key];
    }
  }
  if ((!merged.sport || merged.sport === "unknown") && prev.sport && prev.sport !== "unknown") {
    merged.sport = prev.sport;
  }
  if (merged.date === "1970-01-01" && prev.date && prev.date !== "1970-01-01") {
    merged.date = prev.date;
  }
  const hints = [
    ...new Set([...(prev.routeHints || []), ...(next.routeHints || [])]),
  ];
  if (hints.length) merged.routeHints = hints;
  return merged;
}

export function extractRoutePayload(raw: Record<string, unknown> | null | undefined): {
  summaryPolyline?: string;
  map?: unknown;
  streams?: unknown;
} | null {
  if (!raw) return null;
  const map = raw.map ?? raw.activityMap ?? (raw.activity as Record<string, unknown> | undefined)?.map;
  const streams = raw.streams ?? raw.activityStreams;
  const polyline = mapPolyline(map) ?? (typeof raw.summary_polyline === "string" ? raw.summary_polyline : undefined);
  if (!polyline && !map && !streams) return null;
  return {
    summaryPolyline: polyline,
    map,
    streams,
  };
}
