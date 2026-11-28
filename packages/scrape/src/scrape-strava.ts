import { chromium, type Browser, type Page } from "playwright";
import { buildSummary } from "./summary.js";
import { normalizeSport, mvpSportsIn } from "./sports.js";
import { parseActivityIdFromUrl, parseAthleteIdFromUrl } from "./urls.js";
import type { ArchiveActivity, ProfileMeta, ScrapeResult } from "./types.js";
import { SCRAPER_VERSION } from "./version.js";

interface StravaAthletePayload {
  id?: string;
  firstName?: string;
  lastName?: string;
  location?: { city?: string; state?: string; country?: string };
}

interface StravaActivityPayload {
  id?: string;
  name?: string;
  startLocal?: string;
  activityKind?: { sportType?: string };
  athlete?: { firstName?: string; lastName?: string };
}

async function dismissOverlays(page: Page): Promise<void> {
  for (const label of ["OK", "Accept all", "Allow all", "Not Now"]) {
    try {
      await page.getByRole("button", { name: label }).click({ timeout: 1200 });
      await page.waitForTimeout(400);
    } catch {
      // ignore
    }
  }
}

async function readNextPageProps(page: Page): Promise<Record<string, unknown> | null> {
  const raw = await page
    .$eval("#__NEXT_DATA__", (el) => el.textContent)
    .catch(() => null);
  if (!raw) return null;
  try {
    const data = JSON.parse(raw) as { props?: { pageProps?: Record<string, unknown> } };
    return data.props?.pageProps ?? null;
  } catch {
    return null;
  }
}

function zonesFromAthlete(athlete: StravaAthletePayload): string[] {
  const loc = athlete.location;
  if (!loc) return [];
  const parts = [loc.city, loc.state, loc.country].filter((p): p is string => Boolean(p && p.trim()));
  return [...new Set(parts)];
}

function displayName(athlete: StravaAthletePayload): string | undefined {
  const name = [athlete.firstName, athlete.lastName].filter(Boolean).join(" ").trim();
  return name || undefined;
}

function activityFromPublicPayload(
  payload: StravaActivityPayload,
  sourceUrl: string,
): ArchiveActivity | null {
  const id = payload.id ? String(payload.id) : parseActivityIdFromUrl(sourceUrl);
  if (!id) return null;
  const start = payload.startLocal ?? "";
  const date = start.slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;

  const sport = normalizeSport(payload.activityKind?.sportType);
  const activity: ArchiveActivity = {
    id: `strava-${id}`,
    sport,
    date,
    title: payload.name,
    sourceUrl,
  };
  // Public anonymous activity cards often omit distance/duration/elevation.
  return activity;
}

async function scrapeAthleteMeta(
  page: Page,
  url: string,
): Promise<{
  athleteId: string | null;
  athlete: StravaAthletePayload | null;
  activityHrefs: string[];
}> {
  await page.goto(url, { waitUntil: "domcontentloaded", timeout: 60_000 });
  await page.waitForTimeout(800);
  await dismissOverlays(page);

  const pageProps = await readNextPageProps(page);
  const athlete = (pageProps?.athlete as StravaAthletePayload | undefined) ?? null;
  const athleteId =
    (athlete?.id ? String(athlete.id) : null) ?? parseAthleteIdFromUrl(url);

  const activityHrefs = await page
    .$$eval('a[href*="/activities/"]', (anchors) =>
      [...new Set(anchors.map((a) => (a as { href: string }).href))],
    )
    .catch(() => [] as string[]);

  return { athleteId, athlete, activityHrefs };
}

async function scrapePublicActivity(page: Page, url: string): Promise<ArchiveActivity | null> {
  await page.goto(url, { waitUntil: "domcontentloaded", timeout: 60_000 });
  await page.waitForTimeout(600);
  await dismissOverlays(page);
  const pageProps = await readNextPageProps(page);
  const activity = pageProps?.activity as StravaActivityPayload | undefined;
  if (!activity) return null;
  return activityFromPublicPayload(activity, url);
}

export interface LiveScrapeOptions {
  profileUrl: string;
  /** Extra public activity URLs to merge into the archive. */
  activityUrls?: string[];
  headless?: boolean;
  browser?: Browser;
}

/**
 * Scrape a public Strava Reference Profile with Playwright (no posting credentials).
 *
 * Note: Strava often login-walls the athlete activity feed for anonymous browsers.
 * This still extracts public profile meta from `__NEXT_DATA__` and any public
 * activity pages that remain readable. Prefer `--fixture` for a full MVP seed.
 */
export async function scrapeStravaPublic(options: LiveScrapeOptions): Promise<ScrapeResult> {
  const ownBrowser = !options.browser;
  const browser =
    options.browser ??
    (await chromium.launch({ headless: options.headless !== false }));

  try {
    const page = await browser.newPage({
      userAgent:
        "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
      locale: "en-US",
    });

    const { athleteId, athlete, activityHrefs } = await scrapeAthleteMeta(page, options.profileUrl);

    const activityUrls = [
      ...new Set([...(options.activityUrls ?? []), ...activityHrefs]),
    ].filter((u) => parseActivityIdFromUrl(u));

    const activities: ArchiveActivity[] = [];
    const seen = new Set<string>();
    for (const activityUrl of activityUrls) {
      const row = await scrapePublicActivity(page, activityUrl);
      if (!row || seen.has(row.id)) continue;
      seen.add(row.id);
      activities.push(row);
    }

    activities.sort((a, b) => (a.date === b.date ? a.id.localeCompare(b.id) : a.date.localeCompare(b.date)));

    const zones = athlete ? zonesFromAthlete(athlete) : [];
    for (const a of activities) {
      if (a.geoZone) zones.push(a.geoZone);
    }
    const uniqueZones = [...new Set(zones)].sort();
    const sportsDetected = mvpSportsIn(activities.map((a) => a.sport));

    const notes =
      activities.length === 0
        ? "Public athlete page reachable, but no activity rows were visible anonymously (common Strava login wall). Pass --activity-url for public activities, or use --fixture for an MVP seed archive."
        : "Live public scrape. Distance/duration/elevation may be absent on anonymous activity cards.";

    const profileMeta: ProfileMeta = {
      url: options.profileUrl,
      scrapedAt: new Date().toISOString(),
      sportsDetected: sportsDetected.length > 0 ? sportsDetected : [],
      zones: uniqueZones,
      sourceAthleteId: athleteId ?? undefined,
      sourceDisplayName: athlete ? displayName(athlete) : undefined,
      scrapeMode: activityUrls.length > 0 ? "live+activities" : "live",
      scraperVersion: SCRAPER_VERSION,
      notes,
    };

    return {
      profileMeta,
      activities,
      summary: buildSummary(activities),
    };
  } finally {
    if (ownBrowser) await browser.close();
  }
}
