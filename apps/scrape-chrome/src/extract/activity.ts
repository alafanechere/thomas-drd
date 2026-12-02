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

/**
 * Prefer the stub whose id matches the activity URL.
 * Taking `candidates[0]` is wrong on Strava activity pages (related media /
 * other athletes' activities often appear first) and caused every dump to
 * overwrite the same `raw/<wrong-id>.json`.
 */
export function pickActivityStubForUrl(
  activityUrl: string,
  candidates: Array<NormalizedActivityStub | null | undefined>,
): NormalizedActivityStub | null {
  const expectedId = parseActivityIdFromUrl(activityUrl);
  const list = candidates.filter((c): c is NormalizedActivityStub => Boolean(c?.id));
  if (!list.length) return null;
  if (expectedId) {
    const match = list.find((c) => String(c.id) === expectedId);
    if (match) {
      return { ...match, id: expectedId, sourceUrl: activityUrl };
    }
  }
  // No id match — keep first candidate but force URL id when known so dumps
  // never collapse onto an unrelated related-activity id.
  const first = list[0]!;
  if (expectedId) {
    return { ...first, id: expectedId, sourceUrl: activityUrl, _needsEnrich: true };
  }
  return { ...first, sourceUrl: activityUrl };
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

export type RoutePayload = {
  summaryPolyline?: string;
  map?: unknown;
  streams?: unknown;
};

export function extractRoutePayload(raw: Record<string, unknown> | null | undefined): RoutePayload | null {
  if (!raw) return null;
  const nestedActivity = raw.activity as Record<string, unknown> | undefined;
  const map =
    raw.map ??
    raw.activityMap ??
    nestedActivity?.map ??
    nestedActivity?.activityMap;
  const streams =
    raw.streams ??
    raw.activityStreams ??
    nestedActivity?.streams ??
    nestedActivity?.activityStreams;
  const polyline =
    mapPolyline(map) ??
    (typeof raw.summary_polyline === "string" ? raw.summary_polyline : undefined) ??
    (typeof raw.summaryPolyline === "string" ? raw.summaryPolyline : undefined) ??
    (typeof nestedActivity?.summary_polyline === "string"
      ? nestedActivity.summary_polyline
      : undefined);
  if (!polyline && !map && !streams) return null;
  return {
    summaryPolyline: polyline,
    map,
    streams,
  };
}

/**
 * Merge route fields from several page sources.
 *
 * Important: a present activity stub without `map` must not block richer
 * `pageProps` / react-mount payloads (unlike `??` short-circuit).
 */
export function mergeRoutePayloads(
  ...sources: Array<Record<string, unknown> | null | undefined>
): RoutePayload | null {
  let merged: RoutePayload | null = null;
  for (const source of sources) {
    const next = extractRoutePayload(source);
    if (!next) continue;
    if (!merged) {
      merged = { ...next };
      continue;
    }
    merged = {
      summaryPolyline: merged.summaryPolyline ?? next.summaryPolyline,
      map: merged.map ?? next.map,
      streams: merged.streams ?? next.streams,
    };
  }
  return merged;
}

/** Pull map/streams-bearing objects out of react mounts for route merge. */
export function routeSourcesFromMounts(
  mounts: Array<{ props: Record<string, unknown> }>,
): Record<string, unknown>[] {
  const out: Record<string, unknown>[] = [];
  for (const { props } of mounts) {
    out.push(props);
    const activity = props.activity;
    if (activity && typeof activity === "object") {
      out.push(activity as Record<string, unknown>);
    }
    const pageProps = props.pageProps;
    if (pageProps && typeof pageProps === "object") {
      out.push(pageProps as Record<string, unknown>);
      const nested = (pageProps as Record<string, unknown>).activity;
      if (nested && typeof nested === "object") {
        out.push(nested as Record<string, unknown>);
      }
    }
  }
  return out;
}
