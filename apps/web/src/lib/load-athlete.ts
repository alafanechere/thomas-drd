import { promises as fs } from "node:fs";
import path from "node:path";
import {
  MVP_SPORTS,
  athleteLayoutPaths,
  hasActivityArchive,
  listAthleteIds,
  resolveInWorkspace,
  timelineActivityDir,
  timelineActivityFitPath,
  timelineActivityMetaPath,
  timelineActivityPhotosDir,
  type ArchiveActivity,
  type ArchiveSummary,
  type AthleteIdentity,
  type LifeEvent,
  type PresentCursor,
  type TimelineActivityMeta,
} from "@thomas-drd/shared-state";
import { getSharedStateRoot } from "./workspace";

export type FeedSource = "timeline" | "archive";

export interface FeedItem {
  id: string;
  sport: string;
  title: string;
  start: string;
  distanceM?: number;
  durationS?: number;
  elevationGainM?: number;
  source: FeedSource;
  athleteId: string;
  photoRefs: string[];
  hasFit: boolean;
  geoZone?: string;
  lifeEvent?: string;
}

export interface AthleteViewModel {
  id: string;
  identity: AthleteIdentity | null;
  presentCursor: PresentCursor | null;
  goalMarkdown: string | null;
  planMarkdown: string | null;
  coachNotes: string | null;
  archive: ArchiveActivity[];
  archiveSummary: ArchiveSummary | null;
  timeline: Array<TimelineActivityMeta & { id: string }>;
  lifeEvents: LifeEvent[];
  archivePresent: boolean;
  timelinePresent: boolean;
  workspaceRoot: string;
}

async function readJsonFile<T>(filePath: string): Promise<T | null> {
  try {
    const raw = await fs.readFile(filePath, "utf8");
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

async function readTextFile(filePath: string): Promise<string | null> {
  try {
    return await fs.readFile(filePath, "utf8");
  } catch {
    return null;
  }
}

async function pathExists(filePath: string): Promise<boolean> {
  try {
    await fs.access(filePath);
    return true;
  } catch {
    return false;
  }
}

export function listAthletes(workspaceRoot = getSharedStateRoot()): string[] {
  // Local Viewer includes reserved sample ids such as `_example` (scrape fixture).
  return listAthleteIds(workspaceRoot, { includeReserved: true });
}

export async function resolveDefaultAthleteId(
  preferred?: string | null,
): Promise<string | null> {
  const ids = listAthletes();
  if (preferred && ids.includes(preferred)) return preferred;
  // Prefer the scrape fixture athlete when present.
  if (ids.includes("_example")) return "_example";
  return ids[0] ?? null;
}

async function loadTimeline(
  workspaceRoot: string,
  athleteId: string,
): Promise<Array<TimelineActivityMeta & { id: string }>> {
  const rel = athleteLayoutPaths(athleteId).timelineActivities;
  const abs = resolveInWorkspace(workspaceRoot, rel);
  if (!(await pathExists(abs))) return [];

  const dirs = await fs.readdir(abs, { withFileTypes: true });
  const items: Array<TimelineActivityMeta & { id: string }> = [];

  for (const dir of dirs) {
    // Include sample timeline folders such as `_sample-activity`; skip only dot-dirs.
    if (!dir.isDirectory() || dir.name.startsWith(".")) {
      continue;
    }
    const metaPath = resolveInWorkspace(
      workspaceRoot,
      timelineActivityMetaPath(athleteId, dir.name),
    );
    const meta = await readJsonFile<TimelineActivityMeta>(metaPath);
    if (!meta) continue;
    items.push({ ...meta, id: dir.name });
  }

  items.sort((a, b) => b.start.localeCompare(a.start));
  return items;
}

export async function loadAthlete(athleteId: string): Promise<AthleteViewModel> {
  const workspaceRoot = getSharedStateRoot();
  const p = athleteLayoutPaths(athleteId);

  const [
    identity,
    presentCursor,
    goalMarkdown,
    planMarkdown,
    coachNotes,
    archive,
    archiveSummary,
    timeline,
    lifeEvents,
  ] = await Promise.all([
    readJsonFile<AthleteIdentity>(resolveInWorkspace(workspaceRoot, p.identity)),
    readJsonFile<PresentCursor>(
      resolveInWorkspace(workspaceRoot, p.presentCursor),
    ),
    readTextFile(resolveInWorkspace(workspaceRoot, p.goalsCurrent)),
    readTextFile(resolveInWorkspace(workspaceRoot, p.coachPlan)),
    readTextFile(resolveInWorkspace(workspaceRoot, p.coachNotes)),
    readJsonFile<ArchiveActivity[]>(
      resolveInWorkspace(workspaceRoot, p.activitiesJson),
    ),
    readJsonFile<ArchiveSummary>(
      resolveInWorkspace(workspaceRoot, p.summaryJson),
    ),
    loadTimeline(workspaceRoot, athleteId),
    readJsonFile<LifeEvent[]>(resolveInWorkspace(workspaceRoot, p.lifeEvents)),
  ]);

  return {
    id: athleteId,
    identity,
    presentCursor,
    goalMarkdown,
    planMarkdown,
    coachNotes,
    archive: archive ?? [],
    archiveSummary,
    timeline,
    lifeEvents: lifeEvents ?? [],
    archivePresent: hasActivityArchive(workspaceRoot, athleteId),
    timelinePresent: timeline.length > 0,
    workspaceRoot,
  };
}

function isMvpSport(sport: string): boolean {
  return (MVP_SPORTS as readonly string[]).includes(sport);
}

function archiveTitle(a: ArchiveActivity): string {
  const extra = a as ArchiveActivity & { title?: string };
  if (typeof extra.title === "string" && extra.title.trim()) return extra.title;
  return `${a.sport} · ${a.date}`;
}

export function buildFeed(
  athlete: AthleteViewModel,
  sportFilter?: string | null,
): FeedItem[] {
  const items: FeedItem[] = [];

  for (const a of athlete.timeline) {
    if (!isMvpSport(a.sport)) continue;
    items.push({
      id: a.id,
      sport: a.sport,
      title: a.title,
      start: a.start,
      distanceM: typeof a.distanceM === "number" ? a.distanceM : undefined,
      durationS: typeof a.durationS === "number" ? a.durationS : undefined,
      elevationGainM:
        typeof a.elevationGainM === "number" ? a.elevationGainM : undefined,
      source: "timeline",
      athleteId: athlete.id,
      photoRefs: a.photoRefs ?? [],
      hasFit: true,
      lifeEvent: a.lifeEvent,
    });
  }

  for (const a of athlete.archive) {
    if (!isMvpSport(a.sport)) continue;
    if (items.some((i) => i.id === a.id)) continue;
    items.push({
      id: a.id,
      sport: a.sport,
      title: archiveTitle(a),
      start: a.date,
      distanceM: a.distanceM,
      durationS: a.durationS,
      elevationGainM: a.elevationGainM,
      source: "archive",
      athleteId: athlete.id,
      photoRefs: [],
      hasFit: false,
      geoZone: a.geoZone,
    });
  }

  items.sort((a, b) => b.start.localeCompare(a.start));

  if (sportFilter && sportFilter !== "all") {
    return items.filter((i) => i.sport === sportFilter);
  }
  return items;
}

export async function resolveActivity(
  athleteId: string,
  activityId: string,
): Promise<{
  athlete: AthleteViewModel;
  item: FeedItem;
  fitAbsolutePath: string | null;
  photoAbsolutePaths: string[];
} | null> {
  const athlete = await loadAthlete(athleteId);
  const item = buildFeed(athlete).find((f) => f.id === activityId);
  if (!item) return null;

  let fitAbsolutePath: string | null = null;
  const photoAbsolutePaths: string[] = [];

  if (item.source === "timeline") {
    const fitRel = timelineActivityFitPath(athleteId, activityId);
    const fitAbs = resolveInWorkspace(athlete.workspaceRoot, fitRel);
    if (await pathExists(fitAbs)) fitAbsolutePath = fitAbs;

    const photosDir = resolveInWorkspace(
      athlete.workspaceRoot,
      timelineActivityPhotosDir(athleteId, activityId),
    );
    for (const ref of item.photoRefs) {
      const abs = path.isAbsolute(ref) ? ref : path.join(photosDir, ref);
      if (await pathExists(abs)) photoAbsolutePaths.push(abs);
    }
  }

  return { athlete, item, fitAbsolutePath, photoAbsolutePaths };
}

export async function writePresentCursor(
  athleteId: string,
  date: string,
): Promise<void> {
  const workspaceRoot = getSharedStateRoot();
  const rel = athleteLayoutPaths(athleteId).presentCursor;
  const abs = resolveInWorkspace(workspaceRoot, rel);
  await fs.mkdir(path.dirname(abs), { recursive: true });
  const payload: PresentCursor = { date };
  await fs.writeFile(abs, `${JSON.stringify(payload, null, 2)}\n`, "utf8");
}

export function activityDirAbsolute(
  workspaceRoot: string,
  athleteId: string,
  activityId: string,
): string {
  return resolveInWorkspace(
    workspaceRoot,
    timelineActivityDir(athleteId, activityId),
  );
}
