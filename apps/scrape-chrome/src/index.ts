export { connectOverCdp, disconnectChrome } from "./connect.js";
export type { ConnectOptions, ConnectedChrome } from "./connect.js";
export {
  createProgressLogger,
  formatProgressLine,
  formatProgressTime,
} from "./progress-log.js";
export type { ProgressLogger, ProgressStep } from "./progress-log.js";
export { scrapeStravaViaChromeCdp, resolveActivityPageStub } from "./scrape-cdp.js";
export type { ChromeCdpScrapeOptions, ChromeCdpScrapeResult } from "./scrape-cdp.js";
export { writeChromeReference } from "./write-reference.js";
export type {
  RawActivityDump,
  WriteChromeReferenceOptions,
  WriteChromeReferencePaths,
} from "./write-reference.js";
export {
  defaultSharedStateWorkspace,
  findSharedStateRoot,
} from "./resolve-workspace.js";
export {
  extractRoutePayload,
  mergeRoutePayloads,
  pickActivityStubForUrl,
  routeSourcesFromMounts,
} from "./extract/activity.js";
export type { RoutePayload } from "./extract/activity.js";
export {
  SCRAPER_VERSION,
  DEFAULT_MAX_ACTIVITIES,
  HARD_MAX_ACTIVITIES,
  MAX_WEEK_INTERVALS,
  MAX_EMPTY_WEEKS,
} from "./version.js";

export {
  collectReactMountsFromHtml,
  activitiesFromReactMounts,
} from "./extract/react-props.js";
export { parseActivitiesFromIntervalBody } from "./extract/intervals.js";
export {
  coerceDistanceM,
  coerceDurationS,
  coerceElevationM,
} from "./extract/coerce.js";
export { normalizeActivityPayload } from "./extract/normalize.js";
export {
  formatWeekInterval,
  parseWeekInterval,
  prevWeekInterval,
  nextWeekInterval,
  isoWeekParts,
  approximateDateFromInterval,
} from "./extract/weeks.js";
