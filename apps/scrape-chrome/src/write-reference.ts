import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { ArchiveActivity, ArchiveSummary, ProfileMeta, ScrapeResult } from "@thomas-drd/scrape";

export interface RawActivityDump {
  activityId: string;
  sourceUrl: string;
  scrapedAt: string;
  pageProps?: unknown;
  reactMounts?: unknown;
  route?: {
    summaryPolyline?: string;
    map?: unknown;
    streams?: unknown;
  } | null;
  archiveRow?: ArchiveActivity;
}

export interface WriteChromeReferenceOptions {
  /** Absolute path to `athletes/<id>/` */
  athleteDir: string;
  result: ScrapeResult;
  rawDumps?: RawActivityDump[];
}

export interface WriteChromeReferencePaths {
  profileMetaPath: string;
  activitiesPath: string;
  summaryPath: string;
  rawDir: string;
  routesDir: string;
  layoutDocPath: string;
}

/**
 * Write Viewer-compatible archive files plus raw JSON dumps / routes.
 *
 * Layout (compatible with Local Viewer unlock):
 * ```
 * athletes/<id>/reference/
 *   profile-meta.json
 *   RAW-LAYOUT.md
 *   activity-archive/
 *     activities.json      # bare array (Viewer / Coach)
 *     summary.json
 *     raw/
 *       <strava-id>.json   # per-activity page dump
 *     routes/
 *       <strava-id>.json   # polyline / map / streams when present
 * ```
 */
export async function writeChromeReference(
  options: WriteChromeReferenceOptions,
): Promise<WriteChromeReferencePaths> {
  const { athleteDir, result, rawDumps = [] } = options;
  const referenceDir = join(athleteDir, "reference");
  const archiveDir = join(referenceDir, "activity-archive");
  const rawDir = join(archiveDir, "raw");
  const routesDir = join(archiveDir, "routes");
  await mkdir(rawDir, { recursive: true });
  await mkdir(routesDir, { recursive: true });

  const profileMetaPath = join(referenceDir, "profile-meta.json");
  const activitiesPath = join(archiveDir, "activities.json");
  const summaryPath = join(archiveDir, "summary.json");
  const layoutDocPath = join(referenceDir, "RAW-LAYOUT.md");

  await writeFile(profileMetaPath, `${JSON.stringify(result.profileMeta, null, 2)}\n`, "utf8");
  await writeFile(activitiesPath, `${JSON.stringify(result.activities, null, 2)}\n`, "utf8");
  await writeFile(summaryPath, `${JSON.stringify(result.summary, null, 2)}\n`, "utf8");
  await writeFile(layoutDocPath, rawLayoutMarkdown(), "utf8");

  for (const dump of rawDumps) {
    const id = dump.activityId.replace(/^strava-/, "");
    await writeFile(join(rawDir, `${id}.json`), `${JSON.stringify(dump, null, 2)}\n`, "utf8");
    if (dump.route && (dump.route.summaryPolyline || dump.route.map || dump.route.streams)) {
      await writeFile(
        join(routesDir, `${id}.json`),
        `${JSON.stringify(
          {
            activityId: id,
            sourceUrl: dump.sourceUrl,
            scrapedAt: dump.scrapedAt,
            ...dump.route,
          },
          null,
          2,
        )}\n`,
        "utf8",
      );
    }
  }

  return { profileMetaPath, activitiesPath, summaryPath, rawDir, routesDir, layoutDocPath };
}

function rawLayoutMarkdown(): string {
  return `# Reference raw layout (Chrome CDP scrape)

Viewer / Coach read only:

- \`profile-meta.json\`
- \`activity-archive/activities.json\` (bare JSON array)
- \`activity-archive/summary.json\`

Additional raw dumps from \`@thomas-drd/scrape-chrome\` (optional for Local Viewer):

- \`activity-archive/raw/<strava-activity-id>.json\` — page props / react mounts / archive row
- \`activity-archive/routes/<strava-activity-id>.json\` — polyline / map / streams when present on the activity page
- \`RAW-LAYOUT.md\` — this file

Re-scrape overwrites \`reference/\` only; never touches identity / timeline / coach / goals.
`;
}

export type { ArchiveActivity, ArchiveSummary, ProfileMeta, ScrapeResult };
