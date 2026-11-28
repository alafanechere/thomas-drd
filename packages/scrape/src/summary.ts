import { mvpSportsIn } from "./sports.js";
import type { ArchiveActivity, ArchiveSummary } from "./types.js";

function daysBetweenInclusive(from: string, to: string): number {
  const a = Date.parse(`${from}T00:00:00Z`);
  const b = Date.parse(`${to}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b) || b < a) return 0;
  return Math.floor((b - a) / 86_400_000) + 1;
}

/** Build aggregate seed stats for Coach / Viewer from archive rows. */
export function buildSummary(activities: ArchiveActivity[]): ArchiveSummary {
  const volumeBySport: ArchiveSummary["volumeBySport"] = {};
  const paceAccum: Record<string, { sum: number; n: number }> = {};
  const zones = new Set<string>();
  let from: string | null = null;
  let to: string | null = null;

  for (const a of activities) {
    if (!from || a.date < from) from = a.date;
    if (!to || a.date > to) to = a.date;
    if (a.geoZone) zones.add(a.geoZone);

    const bucket = volumeBySport[a.sport] ?? {
      distanceM: 0,
      durationS: 0,
      elevationGainM: 0,
      count: 0,
    };
    bucket.distanceM = (bucket.distanceM ?? 0) + (a.distanceM ?? 0);
    bucket.durationS = (bucket.durationS ?? 0) + (a.durationS ?? 0);
    bucket.elevationGainM = (bucket.elevationGainM ?? 0) + (a.elevationGainM ?? 0);
    bucket.count = (bucket.count ?? 0) + 1;
    volumeBySport[a.sport] = bucket;

    if (a.paceSecPerKm != null && a.paceSecPerKm > 0) {
      const p = paceAccum[a.sport] ?? { sum: 0, n: 0 };
      p.sum += a.paceSecPerKm;
      p.n += 1;
      paceAccum[a.sport] = p;
    }
  }

  const avgPaceBySport: ArchiveSummary["avgPaceBySport"] = {};
  for (const [sport, { sum, n }] of Object.entries(paceAccum)) {
    if (n > 0) avgPaceBySport[sport] = Math.round(sum / n);
  }

  const spanDays = from && to ? daysBetweenInclusive(from, to) : 0;
  const weeks = spanDays > 0 ? spanDays / 7 : 0;
  const frequencyPerWeek =
    weeks > 0 ? Math.round((activities.length / weeks) * 100) / 100 : activities.length > 0 ? activities.length : 0;

  return {
    activityCount: activities.length,
    volumeBySport,
    frequencyPerWeek,
    avgPaceBySport,
    dateRange: { from, to },
    mvpSportsPresent: mvpSportsIn(activities.map((a) => a.sport)),
    zones: [...zones].sort(),
  };
}
