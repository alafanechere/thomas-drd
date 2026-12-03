import type { Page } from "playwright";
import {
  buildSummary,
  mvpSportsIn,
  type ArchiveActivity,
  type ProfileMeta,
  type ScrapeResult,
} from "@thomas-drd/scrape";
import {
  DEFAULT_MAX_ACTIVITIES,
  HARD_MAX_ACTIVITIES,
  MAX_EMPTY_WEEKS,
  MAX_WEEK_INTERVALS,
  SCRAPER_VERSION,
} from "./version.js";
import {
  activitiesFromReactMounts,
  athleteFromReactMounts,
  collectReactMountsFromDocumentScript,
  collectReactMountsFromHtml,
  readPageMetaScript,
  type ReactMount,
} from "./extract/react-props.js";
import {
  athleteIntervalUrl,
  parseActivitiesFromIntervalBody,
} from "./extract/intervals.js";
import {
  activityFromStub,
  displayName,
  mergeActivity,
  mergeRoutePayloads,
  parseActivityIdFromUrl,
  parseAthleteIdFromUrl,
  pickActivityStubForUrl,
  routeSourcesFromMounts,
  stubToActivity,
  zonesFromAthlete,
} from "./extract/activity.js";
import { normalizeActivityPayload, walkForActivities, type NormalizedActivityStub } from "./extract/normalize.js";
import {
  formatWeekInterval,
  isoWeekParts,
  prevWeekInterval,
} from "./extract/weeks.js";
import type { RawActivityDump } from "./write-reference.js";
import { createProgressLogger, type ProgressLogger } from "./progress-log.js";

export interface ChromeCdpScrapeOptions {
  page: Page;
  profileUrl: string;
  maxActivities?: number;
  /** Visit every activity page for fields + route (default true). */
  visitActivityPages?: boolean;
  /** Delay between activity page visits (ms). */
  activityDelayMs?: number;
  /**
   * Optional sink for formatted progress lines (already tagged/timestamped).
   * Prefer `log` for structured step logging. When neither is set, lines go to stderr.
   */
  onProgress?: (message: string) => void;
  /** Structured progress logger (step + message). Overrides default stderr logger. */
  log?: ProgressLogger;
}

export interface ChromeCdpScrapeResult extends ScrapeResult {
  rawDumps: RawActivityDump[];
}

function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

function resolveLogger(options: ChromeCdpScrapeOptions): ProgressLogger {
  if (options.log) return options.log;
  // When onProgress is provided (e.g. CLI), write through it only — avoid double stderr.
  if (options.onProgress) {
    return createProgressLogger({
      write: options.onProgress,
      onProgress: undefined,
    });
  }
  return createProgressLogger();
}

function routeCaptureLabel(route: RawActivityDump["route"]): string {
  if (!route) return "null";
  const parts: string[] = [];
  if (route.summaryPolyline) parts.push("polyline");
  if (route.map) parts.push("map");
  if (route.streams) parts.push("streams");
  return parts.length ? parts.join("+") : "null";
}

async function readCsrf(page: Page): Promise<string | null> {
  const meta = (await page.evaluate(readPageMetaScript())) as {
    csrf?: string | null;
  };
  return meta.csrf ?? null;
}

async function fetchIntervalInPage(
  page: Page,
  athleteId: string,
  intervalLabel: string,
  csrfToken: string | null,
): Promise<{ ok: boolean; status: number; rows: NormalizedActivityStub[]; authError?: Error }> {
  const url = athleteIntervalUrl(athleteId, intervalLabel);
  const result = await page.evaluate(
    async ({ url, csrfToken }) => {
      const headers: Record<string, string> = {
        Accept:
          "text/javascript, application/javascript, application/ecmascript, application/x-ecmascript, application/json, text/html, */*",
        "X-Requested-With": "XMLHttpRequest",
      };
      if (csrfToken) headers["X-CSRF-Token"] = csrfToken;
      const res = await fetch(url, { credentials: "include", headers });
      const text = await res.text();
      return { status: res.status, text };
    },
    { url, csrfToken },
  );

  if (result.status === 401 || result.status === 403) {
    return {
      ok: false,
      status: result.status,
      rows: [],
      authError: new Error(
        `Strava week interval fetch returned ${result.status} (not logged in or session expired). ` +
          `Log into Strava in this Chrome profile, then re-run the scraper.`,
      ),
    };
  }
  if (result.status < 200 || result.status >= 300) {
    return { ok: false, status: result.status, rows: [] };
  }
  return {
    ok: true,
    status: result.status,
    rows: parseActivitiesFromIntervalBody(result.text, intervalLabel),
  };
}

async function walkWeekIntervals(
  page: Page,
  athleteId: string,
  maxActivities: number,
  csrfToken: string | null,
  log: ProgressLogger,
): Promise<{
  stubs: NormalizedActivityStub[];
  weeksVisited: string[];
  authError: Error | null;
}> {
  const byId = new Map<string, NormalizedActivityStub>();
  let { year, week } = isoWeekParts(new Date());
  let emptyStreak = 0;
  let authError: Error | null = null;
  const visited: string[] = [];

  log(
    "feed",
    `starting week pagination (cap ${MAX_WEEK_INTERVALS} weeks / ${maxActivities} activities, stop after ${MAX_EMPTY_WEEKS} empty)`,
  );

  for (let i = 0; i < MAX_WEEK_INTERVALS && byId.size < maxActivities; i++) {
    const label = formatWeekInterval(year, week);
    visited.push(label);
    const before = byId.size;
    const pageResult = await fetchIntervalInPage(page, athleteId, label, csrfToken);
    if (pageResult.authError) {
      authError = pageResult.authError;
      log("error", `week ${label}: auth failed (${pageResult.status}) — ${pageResult.authError.message}`);
      break;
    }
    if (!pageResult.ok) {
      log(
        "warn",
        `week ${label}: HTTP ${pageResult.status} — skipping (activities so far ${byId.size})`,
      );
    } else if (!pageResult.rows.length) {
      emptyStreak += 1;
      log(
        "feed",
        `week ${label}: empty (${emptyStreak}/${MAX_EMPTY_WEEKS} empty streak, activities so far ${byId.size})`,
      );
      if (emptyStreak >= MAX_EMPTY_WEEKS) {
        log("feed", `stopping pagination after ${MAX_EMPTY_WEEKS} consecutive empty weeks`);
        break;
      }
    } else {
      emptyStreak = 0;
      for (const row of pageResult.rows) {
        if (byId.size >= maxActivities) break;
        if (!byId.has(row.id)) byId.set(row.id, row);
      }
      const added = byId.size - before;
      log(
        "feed",
        `week ${label}: +${added} new (${pageResult.rows.length} in response, ${byId.size} unique so far)`,
      );
    }
    await sleep(120);
    ({ year, week } = prevWeekInterval(year, week));
  }

  log(
    "feed",
    `pagination done — ${visited.length} week(s) visited, ${byId.size} unique activit${byId.size === 1 ? "y" : "ies"} listed`,
  );

  return { stubs: [...byId.values()], weeksVisited: visited, authError };
}

/**
 * Collect candidate stubs from an activity page, then pick by URL id.
 * Exported for unit tests.
 */
export function resolveActivityPageStub(
  activityUrl: string,
  mounts: ReactMount[],
  pageProps: Record<string, unknown> | null,
  htmlMounts: ReactMount[] = [],
): NormalizedActivityStub | null {
  const candidates: NormalizedActivityStub[] = [];

  if (mounts.length) {
    candidates.push(...activitiesFromReactMounts(mounts, "activity-page"));
  }

  if (pageProps) {
    const activity = pageProps.activity as Record<string, unknown> | undefined;
    if (activity) {
      const n = normalizeActivityPayload(activity);
      if (n) candidates.push(n);
    }
    const found: unknown[] = [];
    walkForActivities(pageProps, found);
    for (const item of found) {
      const n = normalizeActivityPayload(item);
      if (n) candidates.push(n);
    }
  }

  if (htmlMounts.length) {
    candidates.push(...activitiesFromReactMounts(htmlMounts, "activity-html"));
  }

  return pickActivityStubForUrl(activityUrl, candidates);
}

async function extractActivityPage(
  page: Page,
  activityUrl: string,
): Promise<{
  row: ArchiveActivity | null;
  dump: RawActivityDump;
}> {
  await page.goto(activityUrl, { waitUntil: "domcontentloaded", timeout: 60_000 });
  await sleep(400);

  const meta = (await page.evaluate(readPageMetaScript())) as {
    nextData?: { props?: { pageProps?: Record<string, unknown> } } | null;
  };
  const mounts = (await page.evaluate(collectReactMountsFromDocumentScript())) as ReactMount[];
  const pageProps = meta.nextData?.props?.pageProps ?? null;

  let stub = resolveActivityPageStub(activityUrl, mounts, pageProps);
  // Full HTML fallback when live DOM mounts / Next props yielded nothing usable.
  if (!stub || stub._needsEnrich) {
    const html = await page.content();
    const htmlMounts = collectReactMountsFromHtml(html);
    const fromHtml = resolveActivityPageStub(activityUrl, mounts, pageProps, htmlMounts);
    if (fromHtml) stub = fromHtml;
  }

  const expectedId = parseActivityIdFromUrl(activityUrl) ?? stub?.id ?? "unknown";
  if (stub && stub.id !== expectedId) {
    stub = { ...stub, id: expectedId, sourceUrl: activityUrl };
  }

  const row = stub ? activityFromStub(stub, activityUrl) : null;
  const route = mergeRoutePayloads(
    stub as Record<string, unknown> | null,
    pageProps?.activity as Record<string, unknown> | undefined,
    pageProps,
    ...routeSourcesFromMounts(mounts),
  );

  const dump: RawActivityDump = {
    activityId: expectedId,
    sourceUrl: activityUrl,
    scrapedAt: new Date().toISOString(),
    pageProps,
    reactMounts: mounts.map((m) => ({ reactClass: m.reactClass, propsKeys: Object.keys(m.props) })),
    route,
    archiveRow: row ?? undefined,
  };

  return { row, dump };
}

/**
 * Scrape a Strava Reference Profile via an existing logged-in Chrome (CDP).
 *
 * Efficiency path (see internal/strava-athlete-html-hooks.md):
 *   1. Parse data-react-props on the athlete page
 *   2. Walk week intervals via same-origin XHR
 *   3. Visit each activity page for fields + route/map
 */
export async function scrapeStravaViaChromeCdp(
  options: ChromeCdpScrapeOptions,
): Promise<ChromeCdpScrapeResult> {
  const maxActivities = Math.min(
    HARD_MAX_ACTIVITIES,
    Math.max(1, options.maxActivities ?? DEFAULT_MAX_ACTIVITIES),
  );
  const visitActivityPages = options.visitActivityPages !== false;
  const activityDelayMs = options.activityDelayMs ?? 150;
  const page = options.page;
  const profileUrl = options.profileUrl.split("#")[0]!.split("?")[0]!;
  const log = resolveLogger(options);

  log("session", `navigating to athlete profile ${profileUrl}`);
  await page.goto(profileUrl, { waitUntil: "domcontentloaded", timeout: 60_000 });
  await sleep(800);

  const pageMeta = (await page.evaluate(readPageMetaScript())) as {
    csrf?: string | null;
    canon?: string | null;
    nextData?: { props?: { pageProps?: Record<string, unknown> } } | null;
    href?: string;
    pathname?: string;
  };
  const mounts = (await page.evaluate(collectReactMountsFromDocumentScript())) as ReactMount[];
  const pageHooksActivities = activitiesFromReactMounts(mounts, "page");
  const athleteFromMounts = athleteFromReactMounts(mounts);
  const pageProps = pageMeta.nextData?.props?.pageProps ?? {};
  const athlete =
    athleteFromMounts ||
    (pageProps.athlete as Record<string, unknown> | undefined) ||
    null;

  const athleteId =
    (athlete?.id != null ? String(athlete.id) : null) ||
    parseAthleteIdFromUrl(profileUrl) ||
    (pageMeta.canon ? parseAthleteIdFromUrl(pageMeta.canon) : null);

  if (!athleteId) {
    throw new Error(`Could not parse Strava athlete id from ${profileUrl}`);
  }

  const csrfToken = pageMeta.csrf ?? (await readCsrf(page));
  const isLoggedIn =
    pageProps.isLoggedIn === true ||
    Boolean(pageProps.currentAthlete) ||
    Boolean(csrfToken);

  const loginSignals: string[] = [];
  if (pageProps.isLoggedIn === true) loginSignals.push("pageProps.isLoggedIn");
  if (pageProps.currentAthlete) loginSignals.push("pageProps.currentAthlete");
  if (csrfToken) loginSignals.push("csrf-meta");
  log(
    "session",
    `athleteId=${athleteId}` +
      ` displayName=${athlete ? displayName(athlete) ?? "(none)" : "(none)"}` +
      ` loggedIn=${isLoggedIn}` +
      (loginSignals.length ? ` signals=[${loginSignals.join(", ")}]` : " signals=[]") +
      ` profileHooks=${pageHooksActivities.length} activities` +
      ` reactMounts=${mounts.length}`,
  );
  if (!isLoggedIn) {
    log(
      "warn",
      "Strava session does not look logged-in — week XHR may 401/403. Sign in in this Chrome profile and re-run.",
    );
  }

  const sourcesUsed = new Set<string>();
  if (pageHooksActivities.length) sourcesUsed.add("page-data-react-props");
  if (csrfToken) sourcesUsed.add("csrf-token-meta");
  for (const m of mounts) {
    if (
      ["MediaThumbnailList", "AthleteProfileHeaderMediaGrid", "Microfrontend"].some((c) =>
        m.reactClass.includes(c),
      )
    ) {
      sourcesUsed.add(`react-class:${m.reactClass}`);
    }
  }

  const weekWalk = await walkWeekIntervals(page, athleteId, maxActivities, csrfToken, log);
  if (weekWalk.stubs.length) sourcesUsed.add("athlete-week-interval");

  const byId = new Map<string, ArchiveActivity>();

  for (const stub of pageHooksActivities) {
    const row = stubToActivity({
      ...stub,
      sourceUrl: `https://www.strava.com/activities/${stub.id}`,
    });
    if (row) byId.set(row.id, row);
  }

  for (const stub of weekWalk.stubs) {
    const row = stubToActivity(stub);
    if (row) {
      byId.set(row.id, mergeActivity(byId.get(row.id), row)!);
    } else if (stub.id) {
      const key = `strava-${stub.id}`;
      const approx = stub.interval
        ? activityFromStub({
            ...stub,
            start_date_local: stub.start_date_local,
          })
        : null;
      if (approx) byId.set(key, mergeActivity(byId.get(key), approx)!);
      else {
        byId.set(
          key,
          mergeActivity(byId.get(key), {
            id: key,
            sport: "unknown",
            date: "1970-01-01",
            sourceUrl: stub.sourceUrl ?? `https://www.strava.com/activities/${stub.id}`,
          })!,
        );
      }
    }
  }

  // Next.js pageProps walk
  if (pageProps) {
    const walked: unknown[] = [];
    walkForActivities(pageProps, walked);
    for (const payload of walked) {
      const n = normalizeActivityPayload(payload);
      if (!n) continue;
      const row = stubToActivity({
        ...n,
        sourceUrl: `https://www.strava.com/activities/${n.id}`,
      });
      if (row) {
        sourcesUsed.add("next-data-pageProps");
        byId.set(row.id, mergeActivity(byId.get(row.id), row)!);
      }
    }
  }

  const ordered = [...byId.values()].slice(0, maxActivities);
  const rawDumps: RawActivityDump[] = [];
  let visitAttempts = 0;
  let enrichCount = 0;
  let routesCaptured = 0;
  let routesMissing = 0;
  let visitFailures = 0;

  if (visitActivityPages) {
    log(
      "activity",
      `visiting ${ordered.length} activity page(s) for fields + routes (delay ${activityDelayMs}ms)`,
    );
    for (let i = 0; i < ordered.length; i++) {
      const stub = ordered[i]!;
      const url =
        stub.sourceUrl ??
        `https://www.strava.com/activities/${stub.id.replace(/^strava-/, "")}`;
      const expectedId =
        parseActivityIdFromUrl(url) ?? stub.id.replace(/^strava-/, "");
      const n = i + 1;
      visitAttempts += 1;
      log("activity", `${n}/${ordered.length} id=${expectedId} GET ${url}`);
      try {
        const { row, dump } = await extractActivityPage(page, url);
        // Always key dumps by the URL we navigated to (never a related-activity id).
        dump.activityId = expectedId;
        dump.sourceUrl = url;
        rawDumps.push(dump);
        const routeParts = routeCaptureLabel(dump.route);
        const hasRoute = routeParts !== "null";
        const routeStatus = hasRoute ? `written (${routeParts})` : "null";
        if (hasRoute) {
          routesCaptured += 1;
        } else {
          routesMissing += 1;
        }
        log("route", `${n}/${ordered.length} id=${expectedId} ${routeStatus}`);
        if (row) {
          enrichCount += 1;
          sourcesUsed.add("activity-page-visit");
          const merged = mergeActivity(byId.get(row.id) ?? stub, {
            ...row,
            id: `strava-${expectedId}`,
            sourceUrl: url,
          })!;
          byId.set(merged.id, merged);
          log(
            "activity",
            `${n}/${ordered.length} id=${expectedId} ok sport=${row.sport} date=${row.date} route=${routeStatus}`,
          );
        } else {
          log(
            "activity",
            `${n}/${ordered.length} id=${expectedId} skip reason=no-archive-row route=${routeStatus}`,
          );
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        visitFailures += 1;
        routesMissing += 1;
        log("activity", `${n}/${ordered.length} id=${expectedId} fail reason=${msg}`);
        log("route", `${n}/${ordered.length} id=${expectedId} error`);
        rawDumps.push({
          activityId: expectedId,
          sourceUrl: url,
          scrapedAt: new Date().toISOString(),
          archiveRow: stub,
        });
      }
      await sleep(activityDelayMs);
    }
    log(
      "activity",
      `pages done — visited ${visitAttempts}/${ordered.length}, ` +
        `enriched ${enrichCount}, failed ${visitFailures}; ` +
        `routes captured ${routesCaptured} / missing ${routesMissing}`,
    );
  } else {
    log(
      "activity",
      "skipped (--skip-activity-pages); raw/ and routes/ will stay empty",
    );
  }

  const activities = [...byId.values()]
    .filter((a) => /^\d{4}-\d{2}-\d{2}$/.test(a.date) && a.date !== "1970-01-01")
    .sort((a, b) => (a.date === b.date ? a.id.localeCompare(b.id) : a.date.localeCompare(b.date)))
    .slice(0, maxActivities);

  const zones = athlete ? zonesFromAthlete(athlete) : [];
  for (const a of activities) {
    if (a.geoZone) zones.push(a.geoZone);
  }
  const uniqueZones = [...new Set(zones)].sort();
  const sportsDetected = mvpSportsIn(activities.map((a) => a.sport));

  let notes: string;
  if (weekWalk.authError) {
    notes = weekWalk.authError.message;
  } else if (!isLoggedIn) {
    notes =
      "CDP scrape ran but Strava did not report logged-in. Log into Strava in this Chrome profile and re-run.";
  } else if (activities.length === 0) {
    notes =
      "Logged-in session detected, but no activity rows were extracted from react-props, week intervals, or activity pages.";
  } else if (!visitActivityPages) {
    notes =
      `Chrome CDP scrape via data-react-props + week intervals` +
      ` (activity pages skipped — routes not captured). ` +
      `Walked ${weekWalk.weeksVisited.length} week page(s) ` +
      `(cap ${MAX_WEEK_INTERVALS} weeks / ${maxActivities} activities). ` +
      `Sources: ${[...sourcesUsed].join(", ")}.`;
  } else {
    notes =
      `Chrome CDP scrape via data-react-props + week intervals` +
      ` (visited ${visitAttempts}/${ordered.length} activity pages,` +
      ` enriched ${enrichCount}, routes ${routesCaptured}/${visitAttempts}). ` +
      `Walked ${weekWalk.weeksVisited.length} week page(s) ` +
      `(cap ${MAX_WEEK_INTERVALS} weeks / ${maxActivities} activities). ` +
      `Sources: ${[...sourcesUsed].join(", ")}.`;
  }

  if (weekWalk.authError && activities.length === 0) {
    throw weekWalk.authError;
  }

  const profileMeta: ProfileMeta = {
    url: `https://www.strava.com/athletes/${athleteId}`,
    scrapedAt: new Date().toISOString(),
    sportsDetected,
    zones: uniqueZones,
    sourceAthleteId: athleteId,
    sourceDisplayName: athlete ? displayName(athlete) : undefined,
    scrapeMode: "chrome-cdp",
    scraperVersion: SCRAPER_VERSION,
    notes,
    sessionLoggedIn: isLoggedIn,
    weekIntervalsVisited: weekWalk.weeksVisited.slice(0, 12),
    pagination: {
      strategy: "react-props+athlete-week-interval+activity-pages",
      intervalType: "week",
      maxWeekIntervals: MAX_WEEK_INTERVALS,
      maxActivities,
      weeksVisitedCount: weekWalk.weeksVisited.length,
      /** Actual navigations attempted (not merely enriched rows). */
      activityPageVisits: visitAttempts,
      activityPagesEnriched: enrichCount,
      activityPageFailures: visitFailures,
      routesCaptured,
      routesMissing,
      activityPagesSkipped: !visitActivityPages,
    },
    extractSources: [...sourcesUsed].sort(),
    rawDumpsCount: rawDumps.length,
  };

  return {
    profileMeta,
    activities,
    summary: buildSummary(activities),
    rawDumps,
  };
}
