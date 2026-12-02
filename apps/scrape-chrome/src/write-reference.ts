import { mkdir, rm, writeFile } from "node:fs/promises";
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
  /** Number of `routes/<id>.json` files written (0 if none had map/polyline/streams). */
  routesWritten: number;
  /** Number of raw dumps that had no route payload. */
  routesSkipped: number;
  /** Number of unique `raw/<id>.json` files written. */
  rawWritten: number;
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

  // Wipe prior raw/routes so on-disk file counts match this run's dumps
  // (avoids stale single-file leftovers when ids were previously wrong).
  await rm(rawDir, { recursive: true, force: true });
  await rm(routesDir, { recursive: true, force: true });
  await mkdir(rawDir, { recursive: true });
  await mkdir(routesDir, { recursive: true });

  const profileMetaPath = join(referenceDir, "profile-meta.json");
  const activitiesPath = join(archiveDir, "activities.json");
  const summaryPath = join(archiveDir, "summary.json");
  const layoutDocPath = join(referenceDir, "RAW-LAYOUT.md");

  // Keep profile-meta dump counts aligned with files we are about to write.
  const routesToWrite = rawDumps.filter(
    (d) => d.route && (d.route.summaryPolyline || d.route.map || d.route.streams),
  ).length;
  const profileMeta: ProfileMeta = {
    ...result.profileMeta,
    rawDumpsCount: rawDumps.length,
    routesWrittenCount: routesToWrite,
  };

  await writeFile(profileMetaPath, `${JSON.stringify(profileMeta, null, 2)}\n`, "utf8");
  await writeFile(activitiesPath, `${JSON.stringify(result.activities, null, 2)}\n`, "utf8");
  await writeFile(summaryPath, `${JSON.stringify(result.summary, null, 2)}\n`, "utf8");
  await writeFile(layoutDocPath, rawLayoutMarkdown(), "utf8");

  let routesWritten = 0;
  let routesSkipped = 0;
  let rawWritten = 0;
  const seenRawIds = new Set<string>();

  for (const dump of rawDumps) {
    const id = dump.activityId.replace(/^strava-/, "");
    if (!id || id === "unknown") {
      routesSkipped += 1;
      continue;
    }
    if (seenRawIds.has(id)) {
      // Should not happen after URL-keyed dumps; keep last write but count once.
      await writeFile(join(rawDir, `${id}.json`), `${JSON.stringify(dump, null, 2)}\n`, "utf8");
    } else {
      seenRawIds.add(id);
      await writeFile(join(rawDir, `${id}.json`), `${JSON.stringify(dump, null, 2)}\n`, "utf8");
      rawWritten += 1;
    }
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
      routesWritten += 1;
    } else {
      routesSkipped += 1;
    }
  }

  if (rawWritten !== rawDumps.length) {
    // Re-write meta with reconciled on-disk counts when duplicates collapsed.
    profileMeta.rawDumpsCount = rawWritten;
    profileMeta.routesWrittenCount = routesWritten;
    profileMeta.rawDumpsDuplicateIdsCollapsed = rawDumps.length - rawWritten;
    await writeFile(profileMetaPath, `${JSON.stringify(profileMeta, null, 2)}\n`, "utf8");
  }

  return {
    profileMetaPath,
    activitiesPath,
    summaryPath,
    rawDir,
    routesDir,
    layoutDocPath,
    routesWritten,
    routesSkipped,
    rawWritten,
  };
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
