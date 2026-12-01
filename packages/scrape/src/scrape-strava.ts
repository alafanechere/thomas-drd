import { chromium, type Browser, type BrowserContext, type Page } from "playwright";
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
  distance?: number;
  elevGain?: number;
  movingTime?: number;
  elapsedTime?: number;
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
  const durationS =
    typeof payload.movingTime === "number"
      ? payload.movingTime
      : typeof payload.elapsedTime === "number"
        ? payload.elapsedTime
        : undefined;
  const distanceM = typeof payload.distance === "number" ? payload.distance : undefined;
  const elevationGainM = typeof payload.elevGain === "number" ? payload.elevGain : undefined;
  const paceSecPerKm =
    distanceM && durationS && distanceM > 0 ? Math.round(durationS / (distanceM / 1000)) : undefined;

  const activity: ArchiveActivity = {
    id: `strava-${id}`,
    sport,
    date,
    title: payload.name,
    sourceUrl,
  };
  if (distanceM !== undefined) activity.distanceM = distanceM;
  if (durationS !== undefined) activity.durationS = durationS;
  if (elevationGainM !== undefined) activity.elevationGainM = elevationGainM;
  if (paceSecPerKm !== undefined) activity.paceSecPerKm = paceSecPerKm;
  return activity;
}

async function scrapeAthleteMeta(
  page: Page,
  url: string,
): Promise<{
  athleteId: string | null;
  athlete: StravaAthletePayload | null;
  activityHrefs: string[];
  isLoggedIn: boolean;
}> {
  await page.goto(url, { waitUntil: "domcontentloaded", timeout: 60_000 });
  await page.waitForTimeout(800);
  await dismissOverlays(page);

  // Logged-in feeds often lazy-load; nudge a couple of scrolls.
  for (let i = 0; i < 4; i++) {
    await page.mouse.wheel(0, 2200);
    await page.waitForTimeout(500);
  }

  const pageProps = await readNextPageProps(page);
  const athlete = (pageProps?.athlete as StravaAthletePayload | undefined) ?? null;
  const athleteId =
    (athlete?.id ? String(athlete.id) : null) ?? parseAthleteIdFromUrl(url);
  const isLoggedIn = pageProps?.isLoggedIn === true || Boolean(pageProps?.currentAthlete);

  const activityHrefs = await page
    .$$eval('a[href*="/activities/"]', (anchors) =>
      [...new Set(anchors.map((a) => (a as { href: string }).href))],
    )
    .catch(() => [] as string[]);

  return { athleteId, athlete, activityHrefs, isLoggedIn };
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
  /** Absolute path to Playwright storageState JSON (logged-in Strava session). */
  storageStatePath?: string;
  /**
   * Use system Google Chrome over CDP (dedicated profile). Preferred for private
   * profiles — avoids Playwright Chromium Google OAuth blocks.
   */
  useSystemChrome?: boolean;
  cdpUrl?: string;
  chromeProfileDir?: string;
}

async function openContext(options: LiveScrapeOptions): Promise<{
  context: BrowserContext;
  browser: Browser | null;
  /** Disconnect/close browser we own. */
  own: boolean;
  /** When true, do not context.close() — CDP default context must stay. */
  cdp: boolean;
  dispose?: () => Promise<void>;
}> {
  if (options.browser) {
    const context =
      options.browser.contexts()[0] ??
      (await options.browser.newContext({
        storageState: options.storageStatePath,
      }));
    return { context, browser: options.browser, own: false, cdp: true };
  }

  if (options.useSystemChrome) {
    const { connectSystemChrome } = await import("./session.js");
    const handle = await connectSystemChrome({
      cdpUrl: options.cdpUrl,
      profileDir: options.chromeProfileDir,
    });
    const context = handle.browser.contexts()[0] ?? (await handle.browser.newContext());
    return {
      context,
      browser: handle.browser,
      own: true,
      cdp: true,
      dispose: async () => handle.close({ killChrome: false }),
    };
  }

  // Anonymous / storageState-only path (may still hit Google blocks if re-login needed)
  const browser = await chromium.launch({
    headless: options.headless !== false,
  });
  const context = await browser.newContext({
    storageState: options.storageStatePath,
    locale: "en-US",
  });
  return { context, browser, own: true, cdp: false };
}

/**
 * Scrape a Strava Reference Profile with Playwright (no posting credentials).
 *
 * Prefer `useSystemChrome` (CDP → real Google Chrome + dedicated profile) for
 * private Reference Profiles. Optional `storageStatePath` is a cookie snapshot.
 */
export async function scrapeStravaPublic(options: LiveScrapeOptions): Promise<ScrapeResult> {
  const { context, browser, own, cdp, dispose } = await openContext(options);

  try {
    const page = context.pages().find((p) => !p.isClosed()) ?? (await context.newPage());

    const { athleteId, athlete, activityHrefs, isLoggedIn } = await scrapeAthleteMeta(
      page,
      options.profileUrl,
    );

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

    const usedSession = Boolean(options.storageStatePath) || Boolean(options.useSystemChrome);
    let notes: string;
    if (activities.length === 0) {
      notes = usedSession
        ? isLoggedIn
          ? "Logged-in session used, but no activity rows were found on the profile. Check visibility / friendship, or pass --activity-url."
          : "Session/CDP was used but Strava did not report logged-in (expired?). Re-run with --login against system Chrome."
        : "Public athlete page reachable, but no activity rows were visible anonymously (common Strava login wall). Use --login (system Chrome CDP), pass --activity-url, or --fixture for an MVP seed archive.";
    } else if (usedSession && isLoggedIn) {
      notes = options.useSystemChrome
        ? "Live scrape via system Google Chrome CDP (dedicated profile)."
        : "Live scrape with saved Strava storageState (local session).";
    } else {
      notes =
        "Live public scrape. Distance/duration/elevation may be absent on anonymous activity cards.";
    }

    const scrapeMode: ProfileMeta["scrapeMode"] =
      usedSession && isLoggedIn
        ? "live+session"
        : activityUrls.length > 0
          ? "live+activities"
          : "live";

    const profileMeta: ProfileMeta = {
      url: options.profileUrl,
      scrapedAt: new Date().toISOString(),
      sportsDetected: sportsDetected.length > 0 ? sportsDetected : [],
      zones: uniqueZones,
      sourceAthleteId: athleteId ?? undefined,
      sourceDisplayName: athlete ? displayName(athlete) : undefined,
      scrapeMode,
      scraperVersion: SCRAPER_VERSION,
      notes,
      sessionUsed: usedSession,
      sessionLoggedIn: isLoggedIn,
      cdp: Boolean(options.useSystemChrome),
    };

    return {
      profileMeta,
      activities,
      summary: buildSummary(activities),
    };
  } finally {
    if (!cdp) {
      await context.close().catch(() => undefined);
    }
    if (dispose) {
      await dispose();
    } else if (own && browser) {
      await browser.close().catch(() => undefined);
    }
  }
}
