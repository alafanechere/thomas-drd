import { mkdir, access, constants, writeFile } from "node:fs/promises";
import { createServer } from "node:net";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { spawn, type ChildProcess } from "node:child_process";
import { setTimeout as delay } from "node:timers/promises";
import { chromium, type Browser, type BrowserContext } from "playwright";

const ENV_STORAGE_STATE = "THOMAS_SCRAPE_STORAGE_STATE";
const ENV_CHROME_PROFILE = "THOMAS_SCRAPE_CHROME_PROFILE";
const ENV_CDP_URL = "THOMAS_SCRAPE_CDP_URL";

const LOGIN_URL = "https://www.strava.com/login";
const DASHBOARD_URL = "https://www.strava.com/dashboard";
const DEFAULT_CDP_PORT = 9222;

function notifyMac(title: string, body: string): void {
  if (process.platform !== "darwin") return;
  const script = `display notification ${JSON.stringify(body)} with title ${JSON.stringify(title)}`;
  spawn("osascript", ["-e", script], { stdio: "ignore", detached: true }).unref();
}

function configRoot(): string {
  const xdg = process.env.XDG_CONFIG_HOME?.trim();
  if (xdg) return join(xdg, "thomas-drd");
  return join(homedir(), ".config", "thomas-drd");
}

/** Default off-repo Playwright storageState path (never under the git workspace). */
export function defaultStorageStatePath(): string {
  return join(configRoot(), "strava-storage-state.json");
}

/** Dedicated Chrome user-data-dir (NOT the main ~/Library/.../Google/Chrome profile). */
export function defaultChromeProfileDir(): string {
  return join(configRoot(), "chrome-profile");
}

/** Augustin's everyday Chrome user-data-dir (macOS). Never delete/wipe this. */
export function defaultSystemChromeUserDataDir(): string {
  if (process.platform === "darwin") {
    return join(homedir(), "Library", "Application Support", "Google", "Chrome");
  }
  if (process.platform === "win32") {
    return join(homedir(), "AppData", "Local", "Google", "Chrome", "User Data");
  }
  return join(homedir(), ".config", "google-chrome");
}

export function defaultCdpUrl(port = DEFAULT_CDP_PORT): string {
  return `http://127.0.0.1:${port}`;
}

/**
 * Resolve storage-state path from CLI flag, then env, then default.
 * Never reads passwords; path only.
 */
export function resolveStorageStatePath(explicit?: string | null): string {
  const fromFlag = explicit?.trim();
  if (fromFlag) return resolve(fromFlag);
  const fromEnv = process.env[ENV_STORAGE_STATE]?.trim();
  if (fromEnv) return resolve(fromEnv);
  return defaultStorageStatePath();
}

export function resolveChromeProfileDir(explicit?: string | null): string {
  const fromFlag = explicit?.trim();
  if (fromFlag) return resolve(fromFlag);
  const fromEnv = process.env[ENV_CHROME_PROFILE]?.trim();
  if (fromEnv) return resolve(fromEnv);
  return defaultChromeProfileDir();
}

export function resolveCdpUrl(explicit?: string | null): string {
  const fromFlag = explicit?.trim();
  if (fromFlag) return fromFlag;
  const fromEnv = process.env[ENV_CDP_URL]?.trim();
  if (fromEnv) return fromEnv;
  return defaultCdpUrl();
}

export async function storageStateExists(path: string): Promise<boolean> {
  try {
    await access(path, constants.R_OK);
    return true;
  } catch {
    return false;
  }
}

function chromeExecutable(): string {
  if (process.platform === "darwin") {
    return "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
  }
  if (process.platform === "win32") {
    return "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
  }
  return "google-chrome";
}

async function portFree(port: number): Promise<boolean> {
  return new Promise((resolvePort) => {
    const server = createServer();
    server.once("error", () => resolvePort(false));
    server.once("listening", () => {
      server.close(() => resolvePort(true));
    });
    server.listen(port, "127.0.0.1");
  });
}

async function waitForCdp(cdpUrl: string, timeoutMs: number): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  let lastErr: unknown;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(`${cdpUrl.replace(/\/$/, "")}/json/version`);
      if (res.ok) return;
      lastErr = new Error(`CDP HTTP ${res.status}`);
    } catch (err) {
      lastErr = err;
    }
    await delay(300);
  }
  throw new Error(
    `Timed out waiting for Chrome CDP at ${cdpUrl}: ${
      lastErr instanceof Error ? lastErr.message : String(lastErr)
    }`,
  );
}

export interface ChromeCdpHandle {
  browser: Browser;
  /** Chrome process we spawned (null when connecting to an already-running CDP). */
  chromeProcess: ChildProcess | null;
  cdpUrl: string;
  profileDir: string;
  /** Close Playwright connection; optionally kill the Chrome we launched. */
  close: (options?: { killChrome?: boolean }) => Promise<void>;
}

function parseCdpPort(cdpUrl: string): number {
  try {
    const u = new URL(cdpUrl);
    return u.port ? Number(u.port) : 9222;
  } catch {
    return DEFAULT_CDP_PORT;
  }
}

/**
 * Connect to system Google Chrome over CDP.
 * Launches Chrome ourselves with a dedicated user-data-dir when nothing is listening.
 * Never touches the default ~/Library/.../Google/Chrome profile.
 */
export async function connectSystemChrome(options: {
  cdpUrl?: string;
  profileDir?: string;
  /** Open this URL in a new tab after connect (optional). */
  startUrl?: string;
}): Promise<ChromeCdpHandle> {
  const cdpUrl = resolveCdpUrl(options.cdpUrl);
  const profileDir = resolveChromeProfileDir(options.profileDir);
  const port = parseCdpPort(cdpUrl);
  await mkdir(profileDir, { recursive: true, mode: 0o700 });

  let chromeProcess: ChildProcess | null = null;
  let launched = false;

  // Prefer an already-debugging Chrome on this port; else launch a dedicated profile.
  try {
    await waitForCdp(cdpUrl, 800);
  } catch {
    if (!(await portFree(port))) {
      throw new Error(
        `Port ${port} is busy but CDP at ${cdpUrl} is not ready. Free the port or pass --cdp-url.`,
      );
    }
    const args = [
      `--remote-debugging-port=${port}`,
      `--user-data-dir=${profileDir}`,
      "--no-first-run",
      "--no-default-browser-check",
      "--disable-blink-features=AutomationControlled",
      options.startUrl ?? DASHBOARD_URL,
    ];
    if (process.platform === "darwin") {
      // `open -na` starts a separate Chrome instance and focuses it (not Playwright).
      chromeProcess = spawn(
        "open",
        ["-na", "Google Chrome", "--args", ...args],
        { stdio: "ignore", detached: true },
      );
    } else {
      chromeProcess = spawn(chromeExecutable(), args, {
        stdio: "ignore",
        detached: true,
      });
    }
    chromeProcess.unref();
    launched = true;
    await waitForCdp(cdpUrl, 45_000);
  }

  const browser = await chromium.connectOverCDP(cdpUrl);
  const context = browser.contexts()[0] ?? (await browser.newContext());
  if (options.startUrl) {
    const page = context.pages()[0] ?? (await context.newPage());
    if (!page.url().includes("strava.com")) {
      await page.goto(options.startUrl, { waitUntil: "domcontentloaded", timeout: 60_000 });
    }
  }

  return {
    browser,
    chromeProcess,
    cdpUrl,
    profileDir,
    close: async ({ killChrome = false } = {}) => {
      await browser.close().catch(() => undefined);
      if (killChrome && launched && chromeProcess?.pid) {
        try {
          process.kill(chromeProcess.pid, "SIGTERM");
        } catch {
          // ignore
        }
      }
    },
  };
}

async function isLoggedIn(context: BrowserContext): Promise<boolean> {
  const page = context.pages()[0] ?? (await context.newPage());
  const props = await page
    .$eval("#__NEXT_DATA__", (el) => {
      try {
        const data = JSON.parse(el.textContent ?? "{}") as {
          props?: { pageProps?: { isLoggedIn?: boolean; currentAthlete?: unknown } };
        };
        return data.props?.pageProps ?? null;
      } catch {
        return null;
      }
    })
    .catch(() => null);

  if (props?.isLoggedIn === true) return true;
  if (props?.currentAthlete) return true;

  const logout = await page
    .locator('a[href*="logout"], button:has-text("Log Out"), a:has-text("Log Out")')
    .count()
    .catch(() => 0);
  return logout > 0;
}

export async function isChromeRunning(): Promise<boolean> {
  if (process.platform === "darwin") {
    return new Promise((resolveRunning) => {
      const p = spawn("pgrep", ["-x", "Google Chrome"]);
      p.on("exit", (code) => resolveRunning(code === 0));
      p.on("error", () => resolveRunning(false));
    });
  }
  return false;
}

/**
 * Wait until everyday Google Chrome has quit so we can relaunch the same
 * user-data-dir with --remote-debugging-port (profile must not be locked).
 */
export async function waitForChromeQuit(timeoutMs = 10 * 60_000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (!(await isChromeRunning())) return;
    await delay(1000);
  }
  throw new Error(
    "Timed out waiting for Google Chrome to quit. Press Cmd+Q in Chrome, then re-run.",
  );
}

export interface LoginOptions {
  /** Absolute path for Playwright storageState JSON (off-repo). */
  storageStatePath: string;
  chromeProfileDir?: string;
  cdpUrl?: string;
  /** Max wait for interactive login (ms). */
  timeoutMs?: number;
  /**
   * When true, use the everyday Chrome user-data-dir (after Chrome has quit).
   * Reuses an existing Strava/Google session without a second login.
   */
  useDefaultProfile?: boolean;
}

/**
 * Attach to system Google Chrome over CDP and persist storageState.
 *
 * Preferred private-profile path (`useDefaultProfile`):
 *   1) Augustin quits everyday Chrome (Cmd+Q) so the profile unlocked
 *   2) We relaunch THAT user-data-dir with --remote-debugging-port (no wipe)
 *   3) Existing Strava/Google session is reused — no password in chat
 *
 * Fallback: dedicated ~/.config/thomas-drd/chrome-profile (empty until he logs in).
 */
export async function loginAndSaveStorageState(options: LoginOptions): Promise<string> {
  const storageStatePath = resolve(options.storageStatePath);
  const timeoutMs = options.timeoutMs ?? 15 * 60_000;
  await mkdir(dirname(storageStatePath), { recursive: true, mode: 0o700 });

  const useDefault = Boolean(options.useDefaultProfile);
  const profileDir = useDefault
    ? resolveChromeProfileDir(options.chromeProfileDir ?? defaultSystemChromeUserDataDir())
    : resolveChromeProfileDir(options.chromeProfileDir);

  if (useDefault) {
    if (await isChromeRunning()) {
      const banner = [
        "",
        "════════════════════════════════════════════════════════════",
        "  ACTION (one step): Quit Google Chrome completely (Cmd+Q).",
        "  We will relaunch YOUR normal Chrome profile with a debug",
        "  port to reuse the Strava session already there.",
        "  Do NOT paste your password into chat.",
        "  We do not wipe or replace your Chrome profile.",
        "════════════════════════════════════════════════════════════",
        "",
      ].join("\n");
      console.error(banner);
      notifyMac("thomas-scrape", "Quit Google Chrome (Cmd+Q) so we can reuse your Strava session.");
      spawn(
        "osascript",
        [
          "-e",
          'display notification "Quit Google Chrome (Cmd+Q) — needed to reuse your Strava login for the scrape." with title "thomas-scrape"',
        ],
        { stdio: "ignore", detached: true },
      ).unref();
      await waitForChromeQuit(timeoutMs);
    }
  }

  const handle = await connectSystemChrome({
    cdpUrl: options.cdpUrl,
    profileDir,
    startUrl: useDefault ? DASHBOARD_URL : LOGIN_URL,
  });

  const context = handle.browser.contexts()[0] ?? (await handle.browser.newContext());
  let page = context.pages().find((p) => !p.isClosed()) ?? (await context.newPage());
  if (!/strava\.com/i.test(page.url())) {
    await page.goto(useDefault ? DASHBOARD_URL : LOGIN_URL, {
      waitUntil: "domcontentloaded",
      timeout: 60_000,
    });
  }

  if (!useDefault) {
    console.error(
      [
        "",
        "════════════════════════════════════════════════════════════",
        "  ACTION (one step): In the Google Chrome window that just",
        "  opened (dedicated debug profile), log into Strava.",
        "  Do NOT paste your password into chat. Leave it open.",
        `  Profile dir: ${handle.profileDir}`,
        `  CDP: ${handle.cdpUrl}`,
        "════════════════════════════════════════════════════════════",
        "",
      ].join("\n"),
    );
    notifyMac("thomas-scrape", "Log into Strava in the dedicated Chrome debug window.");
  } else {
    console.error(`Using everyday Chrome profile via CDP: ${handle.profileDir}`);
  }

  const deadline = Date.now() + timeoutMs;
  try {
    while (Date.now() < deadline) {
      try {
        page = context.pages().find((p) => !p.isClosed()) ?? page;
        if (await isLoggedIn(context)) break;
        const url = page.url();
        if (/strava\.com/i.test(url) && !/\/login|\/register/i.test(url)) {
          if (await isLoggedIn(context)) break;
        }
        await delay(1500);
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        if (/closed|Target page|browser has been closed/i.test(msg)) {
          throw new Error(
            "Chrome/CDP disconnected before login was saved. Re-run --login.",
          );
        }
        throw err;
      }
    }

    if (!(await isLoggedIn(context))) {
      await page.goto(DASHBOARD_URL, { waitUntil: "domcontentloaded", timeout: 60_000 }).catch(() => undefined);
      if (!(await isLoggedIn(context))) {
        throw new Error(
          useDefault
            ? "Everyday Chrome profile opened via CDP, but Strava is not logged in. Log into Strava in that window, or re-run after signing in normally."
            : `Timed out after ${Math.round(timeoutMs / 1000)}s waiting for Strava login. Re-run --login.`,
        );
      }
    }

    await context.storageState({ path: storageStatePath });
    await writeFile(
      join(configRoot(), ".thomas-scrape-session"),
      `${new Date().toISOString()} profile=${handle.profileDir}\n`,
      { mode: 0o600 },
    );
    console.error(`Saved Strava storageState to ${storageStatePath}`);
    console.error(`Chrome profile: ${handle.profileDir}`);
    console.error("storageState is local-only — do not commit it.");
    notifyMac("thomas-scrape", "Strava session captured. Scrape can continue.");
    return storageStatePath;
  } finally {
    await handle.close({ killChrome: false });
  }
}

export { ENV_STORAGE_STATE, ENV_CHROME_PROFILE, ENV_CDP_URL };
