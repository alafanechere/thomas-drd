export { scrapeStravaPublic } from "./scrape-strava.js";
export type { LiveScrapeOptions } from "./scrape-strava.js";
export {
  ENV_STORAGE_STATE,
  ENV_CHROME_PROFILE,
  ENV_CDP_URL,
  defaultStorageStatePath,
  defaultChromeProfileDir,
  defaultSystemChromeUserDataDir,
  defaultCdpUrl,
  connectSystemChrome,
  loginAndSaveStorageState,
  isChromeRunning,
  waitForChromeQuit,
  resolveStorageStatePath,
  resolveChromeProfileDir,
  resolveCdpUrl,
  storageStateExists,
} from "./session.js";
export type { LoginOptions, ChromeCdpHandle } from "./session.js";
export { buildFixtureResult, loadFixtureActivities } from "./fixture.js";
export { writeReferenceArchive } from "./write.js";
export { buildSummary } from "./summary.js";
export { normalizeSport, isMvpSport, mvpSportsIn } from "./sports.js";
export { parseAthleteIdFromUrl, parseActivityIdFromUrl, assertStravaAthleteUrl } from "./urls.js";
export { SCRAPER_VERSION } from "./version.js";
export type {
  ArchiveActivity,
  ArchiveSummary,
  MvpSport,
  ProfileMeta,
  ScrapeResult,
  WriteReferenceOptions,
} from "./types.js";
export { MVP_SPORTS } from "./types.js";
