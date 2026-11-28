import type { AthleteLayoutPaths } from "./types.js";

/** Top-level directory that holds all Fake Athletes in a Shared State workspace. */
export const ATHLETES_DIR = "athletes";

/**
 * Relative layout paths for one athlete under `athletes/<athlete-id>/` (spec §4).
 * Paths use POSIX separators; join with the workspace root at call sites.
 */
export function athleteLayoutPaths(athleteId: string): AthleteLayoutPaths {
  const root = `${ATHLETES_DIR}/${athleteId}`;
  return {
    root,
    identity: `${root}/identity.json`,
    presentCursor: `${root}/present-cursor.json`,
    goalsCurrent: `${root}/goals/current.md`,
    goalsHistory: `${root}/goals/history`,
    profileMeta: `${root}/reference/profile-meta.json`,
    activityArchive: `${root}/reference/activity-archive`,
    activitiesJson: `${root}/reference/activity-archive/activities.json`,
    summaryJson: `${root}/reference/activity-archive/summary.json`,
    coachPlan: `${root}/coach/plan.md`,
    coachNotes: `${root}/coach/notes.md`,
    timelineActivities: `${root}/timeline/activities`,
    lifeEvents: `${root}/timeline/life-events.json`,
    assets: `${root}/assets`,
  };
}

/** Relative path to one synthetic timeline activity folder. */
export function timelineActivityDir(athleteId: string, activityId: string): string {
  return `${athleteLayoutPaths(athleteId).timelineActivities}/${activityId}`;
}

export function timelineActivityMetaPath(athleteId: string, activityId: string): string {
  return `${timelineActivityDir(athleteId, activityId)}/meta.json`;
}

export function timelineActivityFitPath(athleteId: string, activityId: string): string {
  return `${timelineActivityDir(athleteId, activityId)}/activity.fit`;
}

export function timelineActivityPhotosDir(athleteId: string, activityId: string): string {
  return `${timelineActivityDir(athleteId, activityId)}/photos`;
}

/**
 * Core files/dirs expected for a usable athlete folder (init / identity stage).
 * Reference archive, coach plan, and timeline may still be empty stubs.
 */
export function requiredAthleteInitPaths(athleteId: string): string[] {
  const p = athleteLayoutPaths(athleteId);
  return [
    p.identity,
    p.presentCursor,
    p.goalsCurrent,
    p.profileMeta,
    p.activitiesJson,
    p.summaryJson,
    p.coachPlan,
    p.coachNotes,
    p.lifeEvents,
    p.assets,
    p.timelineActivities,
  ];
}
