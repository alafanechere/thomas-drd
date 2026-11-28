import { join } from "node:path";

/**
 * Relative paths under `athletes/<athlete-id>/` that the Coach Agent
 * reads and writes (issue #7 / spec §4–§6).
 */
export const AthleteRelativePaths = {
  identity: "identity.json",
  presentCursor: "present-cursor.json",
  goalCurrent: "goals/current.md",
  goalsHistory: "goals/history",
  profileMeta: "reference/profile-meta.json",
  archiveActivities: "reference/activity-archive/activities.json",
  archiveSummary: "reference/activity-archive/summary.json",
  coachPlan: "coach/plan.md",
  coachNotes: "coach/notes.md",
  timelineActivities: "timeline/activities",
  lifeEvents: "timeline/life-events.json",
  assets: "assets",
} as const;

export type AthleteRelativePathKey = keyof typeof AthleteRelativePaths;

/** Paths the Coach Agent must read before writing a plan / timeline. */
export const COACH_READ_PATHS = [
  AthleteRelativePaths.identity,
  AthleteRelativePaths.presentCursor,
  AthleteRelativePaths.goalCurrent,
  AthleteRelativePaths.archiveActivities,
  AthleteRelativePaths.archiveSummary,
  AthleteRelativePaths.timelineActivities,
  AthleteRelativePaths.lifeEvents,
] as const;

/** Paths the Coach Agent is expected to write / update. */
export const COACH_WRITE_PATHS = [
  AthleteRelativePaths.coachPlan,
  AthleteRelativePaths.coachNotes,
  AthleteRelativePaths.timelineActivities,
  AthleteRelativePaths.lifeEvents,
] as const;

export interface AthletePaths {
  athleteRoot: string;
  identity: string;
  presentCursor: string;
  goalCurrent: string;
  archiveActivities: string;
  archiveSummary: string;
  coachPlan: string;
  coachNotes: string;
  timelineActivities: string;
  lifeEvents: string;
}

/**
 * Resolve absolute paths for one Fake Athlete inside a Shared State Repo root.
 *
 * @param sharedStateRoot Absolute path to the Shared State Repo (contains `athletes/`).
 * @param athleteId Folder name under `athletes/`.
 */
export function resolveAthletePaths(
  sharedStateRoot: string,
  athleteId: string,
): AthletePaths {
  const athleteRoot = join(sharedStateRoot, "athletes", athleteId);
  return {
    athleteRoot,
    identity: join(athleteRoot, AthleteRelativePaths.identity),
    presentCursor: join(athleteRoot, AthleteRelativePaths.presentCursor),
    goalCurrent: join(athleteRoot, AthleteRelativePaths.goalCurrent),
    archiveActivities: join(athleteRoot, AthleteRelativePaths.archiveActivities),
    archiveSummary: join(athleteRoot, AthleteRelativePaths.archiveSummary),
    coachPlan: join(athleteRoot, AthleteRelativePaths.coachPlan),
    coachNotes: join(athleteRoot, AthleteRelativePaths.coachNotes),
    timelineActivities: join(
      athleteRoot,
      AthleteRelativePaths.timelineActivities,
    ),
    lifeEvents: join(athleteRoot, AthleteRelativePaths.lifeEvents),
  };
}

export function activityDir(
  timelineActivitiesDir: string,
  activityId: string,
): string {
  return join(timelineActivitiesDir, activityId);
}

export function activityMetaPath(
  timelineActivitiesDir: string,
  activityId: string,
): string {
  return join(activityDir(timelineActivitiesDir, activityId), "meta.json");
}

export function activityFitPath(
  timelineActivitiesDir: string,
  activityId: string,
): string {
  return join(activityDir(timelineActivitiesDir, activityId), "activity.fit");
}
