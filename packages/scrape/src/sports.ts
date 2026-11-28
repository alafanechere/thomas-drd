import { MVP_SPORTS, type MvpSport } from "./types.js";

/** Map Strava sportType / activity kind labels → archive sport (MVP-normalized when possible). */
const STRAVA_SPORT_MAP: Record<string, string> = {
  run: "running",
  virtualrun: "running",
  trailrun: "trail",
  ride: "cycling",
  virtualride: "cycling",
  gravelride: "cycling",
  mountainbikeride: "cycling",
  ebikeride: "cycling",
  emountainbikeride: "cycling",
  hike: "hiking",
  walk: "hiking",
  trail: "trail",
  running: "running",
  hiking: "hiking",
  cycling: "cycling",
};

export function normalizeSport(raw: string | undefined | null): string {
  if (!raw) return "unknown";
  const key = raw.trim().toLowerCase().replace(/[\s_-]+/g, "");
  return STRAVA_SPORT_MAP[key] ?? raw.trim().toLowerCase();
}

export function isMvpSport(sport: string): sport is MvpSport {
  return (MVP_SPORTS as readonly string[]).includes(sport);
}

export function mvpSportsIn(sports: Iterable<string>): MvpSport[] {
  const set = new Set<MvpSport>();
  for (const s of sports) {
    if (isMvpSport(s)) set.add(s);
  }
  return MVP_SPORTS.filter((s) => set.has(s));
}
