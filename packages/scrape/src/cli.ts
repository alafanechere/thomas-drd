#!/usr/bin/env node
import { resolve } from "node:path";
import { assertStravaAthleteUrl, parseAthleteIdFromUrl } from "./urls.js";
import { buildFixtureResult } from "./fixture.js";
import { scrapeStravaPublic } from "./scrape-strava.js";
import {
  ENV_CDP_URL,
  ENV_CHROME_PROFILE,
  ENV_STORAGE_STATE,
  defaultChromeProfileDir,
  defaultCdpUrl,
  defaultStorageStatePath,
  defaultSystemChromeUserDataDir,
  loginAndSaveStorageState,
  resolveChromeProfileDir,
  resolveCdpUrl,
  resolveStorageStatePath,
  storageStateExists,
} from "./session.js";
import { writeReferenceArchive } from "./write.js";
import { SCRAPER_VERSION } from "./version.js";

function usage(code = 1): never {
  console.error(`thomas-scrape v${SCRAPER_VERSION}

Scrape a Strava Reference Profile into Shared State reference/ files only
(profile-meta.json + activity-archive/). Never writes identity / timeline / coach.

Usage:
  thomas-scrape --login
  thomas-scrape --url <strava-athlete-url> --athlete-dir <athletes/<id>>
  thomas-scrape --fixture --athlete-dir <athletes/<id>> [--url <url>]
  thomas-scrape --url <url> --workspace <shared-state-root> --athlete-id <id>

Options:
  --url <url>              Strava athlete URL (required unless --fixture / --login-only)
  --athlete-dir <path>     Athlete folder (…/athletes/<id>) containing reference/
  --workspace <path>       Shared State workspace root (use with --athlete-id)
  --athlete-id <id>        Athlete id under workspace/athletes/ (default: _example)
  --activity-url <url>     Extra activity URL to include (repeatable)
  --fixture                Write deterministic MVP seed archive (recommended for unlock)
  --login                  Capture Strava session via system Google Chrome CDP
  --use-default-profile    Reuse everyday Chrome user-data-dir (requires Chrome quit first)
  --storage-state <path>   Playwright storageState JSON (default: env ${ENV_STORAGE_STATE}
                           or ${defaultStorageStatePath()})
  --chrome-profile <path>  Chrome user-data-dir (default dedicated: ${defaultChromeProfileDir()})
  --cdp-url <url>          Chrome DevTools endpoint (default: ${defaultCdpUrl()})
  --headed                 Legacy anonymous headed scrape (not used with --login / CDP)
  --help                   Show this help

Session (private profiles — system Chrome CDP only, never Playwright Chromium login):
  Recommended (reuse existing Strava login in everyday Chrome):
  1) thomas-scrape --login --use-default-profile
     → ONE ACTION: Quit Google Chrome (Cmd+Q). We relaunch your normal
       profile (${defaultSystemChromeUserDataDir()}) with
       --remote-debugging-port — no wipe, no password in chat.
  2) thomas-scrape --url https://www.strava.com/athletes/<id> \\
       --workspace ../shared-state --athlete-id <id> --use-default-profile

  Alternative empty dedicated profile: --login (without --use-default-profile)
  → ${defaultChromeProfileDir()}

Environment (paths only — never cookie values):
  ${ENV_STORAGE_STATE}
  ${ENV_CHROME_PROFILE}
  ${ENV_CDP_URL}

Examples:
  thomas-scrape --login
  thomas-scrape --url https://www.strava.com/athletes/63462279 \\
    --workspace ../shared-state --athlete-id thomas-drd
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

function flagAll(argv: string[], name: string): string[] {
  const out: string[] = [];
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === name) {
      const v = argv[i + 1];
      if (v === undefined || v.startsWith("--")) {
        throw new Error(`Missing value for ${name}`);
      }
      out.push(v);
      i++;
    }
  }
  return out;
}

function hasFlag(argv: string[], name: string): boolean {
  return argv.includes(name);
}

function resolveAthleteDir(argv: string[]): string {
  const direct = flagValue(argv, "--athlete-dir");
  if (direct) return resolve(direct);

  const workspace = flagValue(argv, "--workspace");
  if (workspace) {
    const athleteId = flagValue(argv, "--athlete-id") ?? "_example";
    return resolve(workspace, "athletes", athleteId);
  }

  throw new Error("Provide --athlete-dir, or --workspace with optional --athlete-id");
}

async function main(): Promise<void> {
  // pnpm sometimes forwards a literal "--" before flags
  const argv = process.argv.slice(2).filter((a) => a !== "--");
  if (argv.length === 0 || hasFlag(argv, "--help") || hasFlag(argv, "-h")) {
    usage(argv.length === 0 ? 1 : 0);
  }

  const fixture = hasFlag(argv, "--fixture");
  const doLogin = hasFlag(argv, "--login");
  const useDefaultProfile = hasFlag(argv, "--use-default-profile");
  const urlFlag = flagValue(argv, "--url");
  const activityUrls = flagAll(argv, "--activity-url");
  const headed = hasFlag(argv, "--headed");
  const storageStatePath = resolveStorageStatePath(flagValue(argv, "--storage-state"));
  const chromeProfileDir = resolveChromeProfileDir(
    flagValue(argv, "--chrome-profile") ??
      (useDefaultProfile ? defaultSystemChromeUserDataDir() : undefined),
  );
  const cdpUrl = resolveCdpUrl(flagValue(argv, "--cdp-url"));

  if (doLogin) {
    await loginAndSaveStorageState({
      storageStatePath,
      chromeProfileDir,
      cdpUrl,
      useDefaultProfile,
    });
    const wantsScrape = Boolean(urlFlag) || hasFlag(argv, "--athlete-dir") || hasFlag(argv, "--workspace");
    if (!wantsScrape && !fixture) {
      console.log(
        JSON.stringify(
          {
            ok: true,
            login: true,
            storageStatePath,
            chromeProfileDir,
            cdpUrl,
          },
          null,
          2,
        ),
      );
      return;
    }
  }

  const athleteDir = resolveAthleteDir(argv);

  const url =
    urlFlag ??
    (fixture ? "https://www.strava.com/athletes/0" : undefined);
  if (!url) {
    throw new Error("--url is required unless --fixture is set");
  }

  let sourceAthleteId: string | undefined;
  try {
    sourceAthleteId = assertStravaAthleteUrl(url);
  } catch (err) {
    if (!fixture) throw err;
    sourceAthleteId = parseAthleteIdFromUrl(url) ?? "0";
  }

  const hasSession = !fixture && (await storageStateExists(storageStatePath));
  const useSystemChrome =
    !fixture &&
    (doLogin ||
      hasSession ||
      useDefaultProfile ||
      hasFlag(argv, "--cdp-url") ||
      hasFlag(argv, "--chrome-profile"));

  if (!fixture && !useSystemChrome) {
    console.error(
      `No local Strava session yet. For private profiles run: thomas-scrape --login (system Chrome CDP). Anonymous scrape may be empty.`,
    );
  }

  const result = fixture
    ? await buildFixtureResult({ url, sourceAthleteId })
    : await scrapeStravaPublic({
        profileUrl: url,
        activityUrls,
        headless: !headed,
        useSystemChrome,
        cdpUrl,
        chromeProfileDir,
        storageStatePath: hasSession ? storageStatePath : undefined,
      });

  const paths = await writeReferenceArchive({ athleteDir, result });

  console.log(
    JSON.stringify(
      {
        ok: true,
        athleteDir,
        scrapeMode: result.profileMeta.scrapeMode,
        activityCount: result.activities.length,
        sportsDetected: result.profileMeta.sportsDetected,
        zones: result.profileMeta.zones,
        storageStatePath: hasSession ? storageStatePath : undefined,
        chromeProfileDir: useSystemChrome ? chromeProfileDir : undefined,
        cdpUrl: useSystemChrome ? cdpUrl : undefined,
        wrote: paths,
      },
      null,
      2,
    ),
  );
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
