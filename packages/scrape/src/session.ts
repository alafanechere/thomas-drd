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

export interface LoginOptions {
  /** Absolute path for Playwright storageState JSON (off-repo). */
  storageStatePath: string;
  chromeProfileDir?: string;
  cdpUrl?: string;
  /** Max wait for interactive login (ms). */
  timeoutMs?: number;
}

/**
 * Launch real Google Chrome (CDP + dedicated profile). Augustin logs into Strava
 * in that window (Google OAuth works — this is not Playwright Chromium).
 * Saves storageState off-repo for later scrapes; leaves the Chrome profile logged in.
 */
export async function loginAndSaveStorageState(options: LoginOptions): Promise<string> {
  const storageStatePath = resolve(options.storageStatePath);
  const timeoutMs = options.timeoutMs ?? 15 * 60_000;
  await mkdir(dirname(storageStatePath), { recursive: true, mode: 0o700 });

  const handle = await connectSystemChrome({
    cdpUrl: options.cdpUrl,
    profileDir: options.chromeProfileDir,
    startUrl: LOGIN_URL,
  });

  const context = handle.browser.contexts()[0] ?? (await handle.browser.newContext());
  const page = context.pages()[0] ?? (await context.newPage());
  if (!/strava\.com/i.test(page.url())) {
    await page.goto(LOGIN_URL, { waitUntil: "domcontentloaded", timeout: 60_000 });
  }

  const banner = [
    "",
    "════════════════════════════════════════════════════════════",
    "  ACTION (one step): In the Google Chrome window that just",
    "  opened (thomas-drd debug profile — not your main Chrome),",
    "  log into Strava. Google sign-in works in this window.",
    "  Do NOT paste your password into chat.",
    "  Leave the window open; we auto-save when the dashboard",
    "  appears, then scrape continues.",
    `  Profile dir: ${handle.profileDir}`,
    `  CDP: ${handle.cdpUrl}`,
    "════════════════════════════════════════════════════════════",
    "",
  ].join("\n");
  console.error(banner);
  notifyMac(
    "thomas-scrape",
    "Log into Strava in the Google Chrome debug window (Google sign-in OK).",
  );
  if (process.platform === "darwin") {
    spawn(
      "osascript",
      [
        "-e",
        'display dialog "One action: in the Google Chrome window that opened (debug profile), log into Strava. Google sign-in works there. Do not paste your password into Cursor. Leave the window open." buttons {"OK"} default button "OK" with title "thomas-scrape"',
      ],
      { stdio: "ignore", detached: true },
    ).unref();
  }

  const deadline = Date.now() + timeoutMs;
  try {
    while (Date.now() < deadline) {
      try {
        const url = page.url();
        if (/strava\.com/i.test(url) && !/\/login|\/register/i.test(url)) {
          if (await isLoggedIn(context)) break;
        }
        // If still on login after a while, keep waiting — user may be in Google OAuth popup
        if (await isLoggedIn(context)) break;
        await delay(1500);
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        if (/closed|Target page|browser has been closed/i.test(msg)) {
          throw new Error(
            "Chrome/CDP disconnected before login was saved. Re-run --login and leave the debug Chrome window open.",
          );
        }
        throw err;
      }
    }

    if (!(await isLoggedIn(context))) {
      // Last nudge to dashboard
      await page.goto(DASHBOARD_URL, { waitUntil: "domcontentloaded", timeout: 60_000 }).catch(() => undefined);
      if (!(await isLoggedIn(context))) {
        throw new Error(
          `Timed out after ${Math.round(timeoutMs / 1000)}s waiting for Strava login in system Chrome. Re-run --login.`,
        );
      }
    }

    await context.storageState({ path: storageStatePath });
    // Marker so future runs know the dedicated profile was used at least once
    await writeFile(
      join(handle.profileDir, ".thomas-scrape-session"),
      `${new Date().toISOString()}\n`,
      { mode: 0o600 },
    );
    console.error(`Saved Strava storageState to ${storageStatePath}`);
    console.error(`Chrome profile (reuse next time): ${handle.profileDir}`);
    console.error("Neither path is committed — keep them local.");
    notifyMac("thomas-scrape", "Strava session saved from system Chrome.");
    return storageStatePath;
  } finally {
    // Disconnect Playwright only; keep Chrome open so the profile stays warm for scrape.
    await handle.close({ killChrome: false });
  }
}

export { ENV_STORAGE_STATE, ENV_CHROME_PROFILE, ENV_CDP_URL };
