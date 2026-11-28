import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  symlinkSync,
  writeFileSync,
  lstatSync,
  unlinkSync,
} from "node:fs";
import { basename, join, relative, resolve } from "node:path";
import { defaultBankRoot, selectPhotos } from "./bank.js";
import type {
  AssignOptions,
  AssignResult,
  AssignedPhoto,
} from "./types.js";
import { isMvpSport } from "./bank.js";

/** Matches `@thomas-drd/shared-state` `TimelineActivityMeta` (index signature kept loose). */
interface ActivityMeta {
  /** Paths relative to the activity folder, e.g. `photos/<file>.png`. */
  photoRefs?: string[];
  [key: string]: unknown;
}

/**
 * Assign bank photos to an activity folder:
 * - writes files under `<activityDir>/photos/`
 * - merges refs into `<activityDir>/meta.json` under `photos`
 *
 * Shared State layout (spec §4 / §10):
 * `athletes/<id>/timeline/activities/<activity-id>/photos/`
 */
export function assignPhotosToActivity(
  options: AssignOptions,
): AssignResult {
  if (!isMvpSport(options.sport)) {
    throw new Error(`Unsupported sport: ${options.sport}`);
  }

  const activityDir = resolve(options.activityDir);
  const photosDir = join(activityDir, "photos");
  const metaPath = join(activityDir, "meta.json");
  const bankRoot = options.bankRoot ?? defaultBankRoot();
  const mode = options.mode ?? "copy";
  const updateMeta = options.updateMeta !== false;

  mkdirSync(photosDir, { recursive: true });

  const selected = selectPhotos({
    sport: options.sport,
    terrain: options.terrain,
    count: options.count ?? 1,
    seed: options.seed ?? basename(activityDir),
    bankRoot,
  });

  const assigned: AssignedPhoto[] = [];

  for (const entry of selected) {
    if (!existsSync(entry.absolutePath)) {
      throw new Error(`Bank image missing: ${entry.absolutePath}`);
    }

    const destName = entry.filename;
    const destPath = join(photosDir, destName);

    if (existsSync(destPath) || isSymlink(destPath)) {
      unlinkSync(destPath);
    }

    if (mode === "symlink") {
      const target = relative(photosDir, entry.absolutePath);
      symlinkSync(target, destPath);
    } else {
      copyFileSync(entry.absolutePath, destPath);
    }

    assigned.push({
      id: entry.id,
      path: `photos/${destName}`,
      sport: entry.sport,
      terrain: entry.terrain,
      source: entry.source,
      license: entry.license,
    });
  }

  let metaUpdated = false;
  if (updateMeta) {
    const meta = readMeta(metaPath);
    // Shared State contract: `photoRefs` (see TimelineActivityMeta).
    meta.photoRefs = assigned.map((p) => p.path);
    writeFileSync(metaPath, `${JSON.stringify(meta, null, 2)}\n`, "utf8");
    metaUpdated = true;
  }

  return {
    photos: assigned,
    photosDir,
    metaPath,
    metaUpdated,
  };
}

function isSymlink(path: string): boolean {
  try {
    return lstatSync(path).isSymbolicLink();
  } catch {
    return false;
  }
}

function readMeta(metaPath: string): ActivityMeta {
  if (!existsSync(metaPath)) {
    return {};
  }
  try {
    return JSON.parse(readFileSync(metaPath, "utf8")) as ActivityMeta;
  } catch (err) {
    throw new Error(
      `Failed to parse activity meta at ${metaPath}: ${(err as Error).message}`,
    );
  }
}
