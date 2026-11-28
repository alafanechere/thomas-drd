/**
 * `@fake-athlete/coach-contract`
 *
 * Standalone package for Coach Agent Shared State I/O (#7),
 * Present Cursor / Goal regen stubs (#8), and Life Events rules (#9).
 * No in-app LLM.
 */

export {
  AthleteRelativePaths,
  COACH_READ_PATHS,
  COACH_WRITE_PATHS,
  resolveAthletePaths,
  activityDir,
  activityMetaPath,
  activityFitPath,
  type AthletePaths,
  type AthleteRelativePathKey,
} from "./paths.js";

export {
  MvpSportSchema,
  MVP_SPORTS,
  type MvpSport,
} from "./schemas/mvp-sports.js";
export {
  IsoDateSchema,
  PresentCursorSchema,
  type IsoDate,
  type PresentCursor,
} from "./schemas/present-cursor.js";
export {
  AthleteIdentitySchema,
  type AthleteIdentity,
} from "./schemas/identity.js";
export {
  ActivityMetaSchema,
  type ActivityMeta,
} from "./schemas/activity-meta.js";
export {
  LifeEventTypeSchema,
  LifeEventSchema,
  LifeEventsFileSchema,
  type LifeEventType,
  type LifeEvent,
  type LifeEventsFile,
} from "./schemas/life-events.js";
export {
  ArchiveActivitySchema,
  ActivityArchiveFileSchema,
  ArchiveSummarySchema,
  type ArchiveActivity,
  type ActivityArchiveFile,
  type ArchiveSummary,
} from "./schemas/archive.js";

export {
  REGEN_RULES,
  activityRegenDecision,
  partitionTimelineByPresentCursor,
  partitionLifeEventsByPresentCursor,
  buildRegenPlanStub,
  type RegenDecision,
  type PartitionedTimeline,
  type RegenPlanStub,
  type BuildRegenPlanInput,
} from "./regen/rules.js";

export {
  LIFE_EVENT_TYPE_RULES,
  DEFAULT_MIN_GAP_DAYS,
  createRng,
  pickWeightedType,
  sampleDurationDays,
  expectedEventCount,
  type LifeEventTypeRule,
  type LifeEventGenerationConfig,
} from "./life-events/rules.js";
export {
  generateLifeEvents,
  toLifeEventsFile,
  writeLifeEventsFile,
} from "./life-events/generate.js";

export {
  readPresentCursor,
  readIdentity,
  readGoalMarkdown,
  readLifeEventsFile,
  readActivityArchive,
  readTimelineActivityMetas,
  loadCoachReadableState,
  type CoachReadableState,
} from "./io/read.js";
