import { readFile, readdir } from "node:fs/promises";
import { join } from "node:path";
import {
  ActivityMetaSchema,
  type ActivityMeta,
} from "../schemas/activity-meta.js";
import {
  PresentCursorSchema,
  type PresentCursor,
} from "../schemas/present-cursor.js";
import {
  LifeEventsFileSchema,
  type LifeEventsFile,
} from "../schemas/life-events.js";
import {
  ActivityArchiveFileSchema,
  type ActivityArchiveFile,
} from "../schemas/archive.js";
import { AthleteIdentitySchema, type AthleteIdentity } from "../schemas/identity.js";
import type { AthletePaths } from "../paths.js";

async function readJsonFile(path: string): Promise<unknown> {
  const raw = await readFile(path, "utf8");
  return JSON.parse(raw) as unknown;
}

export async function readPresentCursor(path: string): Promise<PresentCursor> {
  return PresentCursorSchema.parse(await readJsonFile(path));
}

export async function readIdentity(path: string): Promise<AthleteIdentity> {
  return AthleteIdentitySchema.parse(await readJsonFile(path));
}

export async function readGoalMarkdown(path: string): Promise<string> {
  return readFile(path, "utf8");
}

export async function readLifeEventsFile(path: string): Promise<LifeEventsFile> {
  return LifeEventsFileSchema.parse(await readJsonFile(path));
}

export async function readActivityArchive(
  path: string,
): Promise<ActivityArchiveFile> {
  return ActivityArchiveFileSchema.parse(await readJsonFile(path));
}

/**
 * Load all timeline activity meta.json companions (best-effort skip missing).
 */
export async function readTimelineActivityMetas(
  timelineActivitiesDir: string,
): Promise<ActivityMeta[]> {
  let entries: string[];
  try {
    entries = await readdir(timelineActivitiesDir);
  } catch (error) {
    const err = error as NodeJS.ErrnoException;
    if (err.code === "ENOENT") return [];
    throw error;
  }

  const metas: ActivityMeta[] = [];
  for (const id of entries) {
    const metaPath = join(timelineActivitiesDir, id, "meta.json");
    try {
      const raw = await readJsonFile(metaPath);
      metas.push(ActivityMetaSchema.parse(raw));
    } catch (error) {
      const err = error as NodeJS.ErrnoException;
      if (err.code === "ENOENT") continue;
      throw error;
    }
  }
  return metas.sort((a, b) =>
    a.date === b.date ? a.id.localeCompare(b.id) : a.date.localeCompare(b.date),
  );
}

export interface CoachReadableState {
  identity?: AthleteIdentity;
  presentCursor: PresentCursor;
  goalMarkdown?: string;
  archive?: ActivityArchiveFile;
  timelineActivities: ActivityMeta[];
  lifeEvents?: LifeEventsFile;
}

/**
 * Best-effort load of Coach-readable Shared State for one athlete.
 * Present Cursor is required; other files may be absent mid-setup.
 */
export async function loadCoachReadableState(
  paths: AthletePaths,
): Promise<CoachReadableState> {
  const presentCursor = await readPresentCursor(paths.presentCursor);
  const state: CoachReadableState = {
    presentCursor,
    timelineActivities: await readTimelineActivityMetas(paths.timelineActivities),
  };

  try {
    state.identity = await readIdentity(paths.identity);
  } catch (error) {
    const err = error as NodeJS.ErrnoException;
    if (err.code !== "ENOENT") throw error;
  }

  try {
    state.goalMarkdown = await readGoalMarkdown(paths.goalCurrent);
  } catch (error) {
    const err = error as NodeJS.ErrnoException;
    if (err.code !== "ENOENT") throw error;
  }

  try {
    state.archive = await readActivityArchive(paths.archiveActivities);
  } catch (error) {
    const err = error as NodeJS.ErrnoException;
    if (err.code !== "ENOENT") throw error;
  }

  try {
    state.lifeEvents = await readLifeEventsFile(paths.lifeEvents);
  } catch (error) {
    const err = error as NodeJS.ErrnoException;
    if (err.code !== "ENOENT") throw error;
  }

  return state;
}
