import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { buildSummary } from "./summary.js";
import { mvpSportsIn } from "./sports.js";
import type { ArchiveActivity, ProfileMeta, ScrapeResult } from "./types.js";
import { SCRAPER_VERSION } from "./version.js";

/** `dist/` → package root; keeps fixtures outside the emit tree. */
const packageRoot = join(dirname(fileURLToPath(import.meta.url)), "..");

/** Deterministic MVP seed when live Strava pages are login-walled. */
export async function loadFixtureActivities(): Promise<ArchiveActivity[]> {
  const path = join(packageRoot, "fixtures", "sample-activities.json");
  const raw = JSON.parse(await readFile(path, "utf8")) as ArchiveActivity[];
  return raw;
}

export async function buildFixtureResult(options: {
  url: string;
  sourceAthleteId?: string;
}): Promise<ScrapeResult> {
  const activities = await loadFixtureActivities();
  const zones = [
    ...new Set(activities.map((a) => a.geoZone).filter((z): z is string => Boolean(z))),
  ].sort();
  const sportsDetected = mvpSportsIn(activities.map((a) => a.sport));

  const profileMeta: ProfileMeta = {
    url: options.url,
    scrapedAt: new Date().toISOString(),
    sportsDetected,
    zones,
    sourceAthleteId: options.sourceAthleteId,
    scrapeMode: "fixture",
    scraperVersion: SCRAPER_VERSION,
    notes:
      "Fixture Activity Archive for MVP unlock (Viewer / Coach). Not a live Strava scrape. Re-run with --url for live public meta; Strava often login-walls activity feeds for anonymous browsers.",
  };

  return {
    profileMeta,
    activities,
    summary: buildSummary(activities),
  };
}
