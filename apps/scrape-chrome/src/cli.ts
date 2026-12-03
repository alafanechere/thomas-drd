#!/usr/bin/env node
import { resolve } from "node:path";
import { connectOverCdp, disconnectChrome } from "./connect.js";
import { createProgressLogger } from "./progress-log.js";
import { defaultSharedStateWorkspace } from "./resolve-workspace.js";
import { scrapeStravaViaChromeCdp } from "./scrape-cdp.js";
import { writeChromeReference } from "./write-reference.js";
import {
  DEFAULT_MAX_ACTIVITIES,
  HARD_MAX_ACTIVITIES,
  SCRAPER_VERSION,
} from "./version.js";

const DEFAULT_URL = "https://www.strava.com/athletes/63462279";
const DEFAULT_ATHLETE_ID = "thomas-drd";

function usage(code = 1): never {
  console.error(`thomas-scrape-chrome v${SCRAPER_VERSION}

Attach to an already-running Chrome (CDP) that is logged into Strava, scrape a
Reference Profile, and write Shared State reference/ JSON (Viewer-compatible + raw dumps).

Does NOT launch Chromium and does NOT automate Google OAuth.

Progress lines go to stderr as: HH:MM:SS [step] message
  steps: cdp | session | feed | activity | route | write | done | warn | error

Usage:
  thomas-scrape-chrome --athlete-id thomas-drd
  thomas-scrape-chrome --url <strava-athlete-url> --athlete-dir <athletes/<id>>
  thomas-scrape-chrome --url <url> --workspace <shared-state-root> --athlete-id <id>

Options:
  --url <url>              Strava athlete URL (default: Emma Hareng ${DEFAULT_URL})
  --athlete-dir <path>     Athlete folder (…/athletes/<id>)
  --workspace <path>       Shared State root (default: monorepo packages/shared-state)
  --athlete-id <id>        Athlete id under workspace/athletes/ (default: ${DEFAULT_ATHLETE_ID})
  --cdp <url>              Chrome CDP endpoint (default: http://127.0.0.1:9222 or CHROME_CDP_URL)
  --max-activities <n>     Cap (default ${DEFAULT_MAX_ACTIVITIES}, hard max ${HARD_MAX_ACTIVITIES})
  --skip-activity-pages    Only use profile + week intervals (no per-activity visits / routes)
  --help                   Show this help

Mac quick start (dedicated profile — avoids locking Default):
  # Terminal 1 — quit Chrome first, then:
  /Applications/Google\\ Chrome.app/Contents/MacOS/Google\\ Chrome \\
    --remote-debugging-port=9222 \\
    --user-data-dir="$HOME/chrome-debug-thomas-drd"

  # Sign into Strava once in that window (Google Sign-In stays in the profile).

  # Terminal 2 — from the repo (after pnpm install; script builds first):
  pnpm --filter @thomas-drd/scrape-chrome scrape:thomas-drd
`);
  process.exit(code);
}

function flagValue(argv: string[], name: string): string | undefined {
  const i = argv.indexOf(name);
  if (i === -1) return undefined;
  const v = argv[i + 1];
  if (v === undefined || v.startsWith("--")) {
    throw new Error(`Missing value for ${name}`);
  }
  return v;
}

function hasFlag(argv: string[], name: string): boolean {
  return argv.includes(name);
}

function resolveAthleteDir(argv: string[]): string {
  const direct = flagValue(argv, "--athlete-dir");
  if (direct) return resolve(direct);

  const workspaceFlag = flagValue(argv, "--workspace");
  const workspace = workspaceFlag
    ? resolve(workspaceFlag)
    : defaultSharedStateWorkspace();
  const athleteId = flagValue(argv, "--athlete-id") ?? DEFAULT_ATHLETE_ID;
  return resolve(workspace, "athletes", athleteId);
}

async function main(): Promise<void> {
  const argv = process.argv.slice(2);
  if (hasFlag(argv, "--help") || hasFlag(argv, "-h")) {
    usage(0);
  }

  const url = flagValue(argv, "--url") ?? DEFAULT_URL;
  const athleteDir = resolveAthleteDir(argv);
  const referenceDir = resolve(athleteDir, "reference");
  const cdpUrl = flagValue(argv, "--cdp") ?? process.env.CHROME_CDP_URL ?? "http://127.0.0.1:9222";
  const maxRaw = flagValue(argv, "--max-activities");
  const maxActivities = maxRaw
    ? Math.min(HARD_MAX_ACTIVITIES, Math.max(1, Number(maxRaw)))
    : DEFAULT_MAX_ACTIVITIES;
  if (maxRaw && !Number.isFinite(maxActivities)) {
    throw new Error(`Invalid --max-activities: ${maxRaw}`);
  }
  const skipActivityPages = hasFlag(argv, "--skip-activity-pages");

  const log = createProgressLogger();
  log("cdp", `thomas-scrape-chrome v${SCRAPER_VERSION}`);
  log("cdp", `endpoint=${cdpUrl}`);
  log("write", `athleteDir=${athleteDir}`);
  log("write", `output → ${referenceDir}`);
  log(
    "cdp",
    `profileUrl=${url} maxActivities=${maxActivities}` +
      ` visitActivityPages=${!skipActivityPages}`,
  );

  const { browser, page } = await connectOverCdp({ cdpUrl, log });

  try {
    const result = await scrapeStravaViaChromeCdp({
      page,
      profileUrl: url,
      maxActivities,
      visitActivityPages: !skipActivityPages,
      log,
    });

    const pagination = result.profileMeta.pagination as
      | { weeksVisitedCount?: number; activityPageVisits?: number }
      | undefined;
    const listed = pagination?.weeksVisitedCount;
    const visits = pagination?.activityPageVisits ?? 0;
    log(
      "write",
      `scrape finished — activitiesListed=${result.activities.length}` +
        ` weeksVisited=${listed ?? "?"}` +
        ` pagesVisited=${visits}` +
        ` rawDumps=${result.rawDumps.length}; writing reference/…`,
    );

    const paths = await writeChromeReference({
      athleteDir,
      result,
      rawDumps: result.rawDumps,
    });

    log(
      "write",
      `raw dumps written=${paths.rawWritten}` +
        ` routes written=${paths.routesWritten}` +
        ` routes skipped/null=${paths.routesSkipped}`,
    );
    if (paths.rawWritten !== result.rawDumps.length) {
      log(
        "warn",
        `raw dump list had ${result.rawDumps.length} entries but only ${paths.rawWritten} unique files on disk`,
      );
    }

    log(
      "done",
      `summary activitiesListed=${result.activities.length}` +
        ` pagesVisited=${visits}` +
        ` rawDumps=${paths.rawWritten}` +
        ` routesWritten=${paths.routesWritten}` +
        ` output=${referenceDir}`,
    );

    console.log(
      JSON.stringify(
        {
          ok: true,
          athleteDir,
          referenceDir,
          scrapeMode: result.profileMeta.scrapeMode,
          activityCount: result.activities.length,
          pagesVisited: visits,
          rawDumps: result.rawDumps.length,
          rawWritten: paths.rawWritten,
          routesWritten: paths.routesWritten,
          routesSkipped: paths.routesSkipped,
          sportsDetected: result.profileMeta.sportsDetected,
          zones: result.profileMeta.zones,
          wrote: paths,
        },
        null,
        2,
      ),
    );
  } finally {
    log("cdp", "disconnecting Playwright from Chrome (browser stays open)");
    await disconnectChrome(browser);
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
