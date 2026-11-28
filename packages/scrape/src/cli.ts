#!/usr/bin/env node
import { resolve } from "node:path";
import { assertStravaAthleteUrl, parseAthleteIdFromUrl } from "./urls.js";
import { buildFixtureResult } from "./fixture.js";
import { scrapeStravaPublic } from "./scrape-strava.js";
import { writeReferenceArchive } from "./write.js";
import { SCRAPER_VERSION } from "./version.js";

function usage(code = 1): never {
  console.error(`thomas-scrape v${SCRAPER_VERSION}

Scrape a public Strava Reference Profile into Shared State reference/ files only
(profile-meta.json + activity-archive/). Never writes identity / timeline / coach.

Usage:
  thomas-scrape --url <strava-athlete-url> --athlete-dir <athletes/<id>>
  thomas-scrape --fixture --athlete-dir <athletes/<id>> [--url <url>]
  thomas-scrape --url <url> --workspace <shared-state-root> --athlete-id <id>

Options:
  --url <url>              Public Strava athlete URL (required unless --fixture)
  --athlete-dir <path>     Athlete folder (…/athletes/<id>) containing reference/
  --workspace <path>       Shared State workspace root (use with --athlete-id)
  --athlete-id <id>        Athlete id under workspace/athletes/ (default: _example)
  --activity-url <url>     Extra public activity URL to include (repeatable)
  --fixture                Write deterministic MVP seed archive (recommended for unlock)
  --headed                 Run Playwright headed (debug)
  --help                   Show this help

Examples:
  # Populate the sample athlete (MVP unlock)
  pnpm --filter @thomas-drd/scrape exec thomas-scrape --fixture \\
    --athlete-dir ../shared-state/athletes/_example

  # Live public meta (activity feed often login-walled anonymously)
  thomas-scrape --url https://www.strava.com/athletes/2675309 \\
    --workspace ../shared-state --athlete-id _example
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
  const argv = process.argv.slice(2);
  if (argv.length === 0 || hasFlag(argv, "--help") || hasFlag(argv, "-h")) {
    usage(argv.length === 0 ? 1 : 0);
  }

  const fixture = hasFlag(argv, "--fixture");
  const urlFlag = flagValue(argv, "--url");
  const athleteDir = resolveAthleteDir(argv);
  const activityUrls = flagAll(argv, "--activity-url");
  const headed = hasFlag(argv, "--headed");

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

  const result = fixture
    ? await buildFixtureResult({ url, sourceAthleteId })
    : await scrapeStravaPublic({
        profileUrl: url,
        activityUrls,
        headless: !headed,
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
