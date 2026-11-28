import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { WriteReferenceOptions } from "./types.js";

/**
 * Idempotently write scrape outputs under `athletes/<id>/reference/` only.
 * Does not touch identity, goals, coach, timeline, or assets.
 */
export async function writeReferenceArchive(options: WriteReferenceOptions): Promise<{
  profileMetaPath: string;
  activitiesPath: string;
  summaryPath: string;
}> {
  const { athleteDir, result } = options;
  const referenceDir = join(athleteDir, "reference");
  const archiveDir = join(referenceDir, "activity-archive");
  await mkdir(archiveDir, { recursive: true });

  const profileMetaPath = join(referenceDir, "profile-meta.json");
  const activitiesPath = join(archiveDir, "activities.json");
  const summaryPath = join(archiveDir, "summary.json");

  await writeFile(profileMetaPath, `${JSON.stringify(result.profileMeta, null, 2)}\n`, "utf8");
  // Bare array — matches Shared State sample `athletes/_example/reference/activity-archive/activities.json`
  await writeFile(activitiesPath, `${JSON.stringify(result.activities, null, 2)}\n`, "utf8");
  await writeFile(summaryPath, `${JSON.stringify(result.summary, null, 2)}\n`, "utf8");

  return { profileMetaPath, activitiesPath, summaryPath };
}
