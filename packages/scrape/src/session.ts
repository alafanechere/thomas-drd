import { mkdir, access, constants } from "node:fs/promises";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { createInterface } from "node:readline/promises";
import { stdin as input, stdout as output } from "node:process";
import { spawn } from "node:child_process";
import { chromium, type BrowserContext } from "playwright";

const ENV_STORAGE_STATE = "THOMAS_SCRAPE_STORAGE_STATE";
const LOGIN_URL = "https://www.strava.com/login";
const DASHBOARD_URL = "https://www.strava.com/dashboard";

function notifyMac(title: string, body: string): void {
  if (process.platform !== "darwin") return;
  const script = `display notification ${JSON.stringify(body)} with title ${JSON.stringify(title)}`;
  spawn("osascript", ["-e", script], { stdio: "ignore", detached: true }).unref();
}

/** Default off-repo path (never under the git workspace). */
export function defaultStorageStatePath(): string {
  const xdg = process.env.XDG_CONFIG_HOME?.trim();
  if (xdg) return join(xdg, "thomas-drd", "strava-storage-state.json");
  // macOS / Linux fallback under the home config dir
  return join(homedir(), ".config", "thomas-drd", "strava-storage-state.json");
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

export async function storageStateExists(path: string): Promise<boolean> {
  try {
    await access(path, constants.R_OK);
    return true;
  } catch {
    return false;
  }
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

  // Fallback: classic Strava chrome
  const logout = await page.locator('a[href*="logout"], button:has-text("Log Out")').count();
  return logout > 0;
}

export interface LoginOptions {
  /** Absolute path for Playwright storageState JSON (off-repo). */
  storageStatePath: string;
  /** Max wait for interactive login (ms). */
  timeoutMs?: number;
}

/**
 * Headed Chromium: Augustin logs into Strava in the window (no password on argv).
 * Saves Playwright `storageState` to an off-repo path, then closes the browser.
 */
export async function loginAndSaveStorageState(options: LoginOptions): Promise<string> {
  const storageStatePath = resolve(options.storageStatePath);
  const timeoutMs = options.timeoutMs ?? 15 * 60_000;
  await mkdir(dirname(storageStatePath), { recursive: true, mode: 0o700 });

  const browser = await chromium.launch({
    headless: false,
    channel: process.platform === "darwin" ? "chrome" : undefined,
  });

  const context = await browser.newContext({
    locale: "en-US",
    userAgent:
      "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
  });

  const page = await context.newPage();
  await page.goto(LOGIN_URL, { waitUntil: "domcontentloaded", timeout: 60_000 });

  const tty = Boolean(input.isTTY);
  const banner = [
    "",
    "════════════════════════════════════════════════════════════",
    "  ACTION REQUIRED — log into Strava in the Chrome window",
    "  that just opened. Do NOT paste your password into chat.",
    tty
      ? "  When you see your Strava dashboard / feed, press Enter"
      : "  When you see your Strava dashboard / feed, wait —",
    tty
      ? "  here in this terminal to save the session."
      : "  this process auto-saves once login is detected.",
    "════════════════════════════════════════════════════════════",
    "",
  ].join("\n");
  console.error(banner);
  notifyMac("thomas-scrape", "Log into Strava in the Chrome window that just opened.");

  const deadline = Date.now() + timeoutMs;
  let rl: ReturnType<typeof createInterface> | null = null;

  try {
    const pollPromise = (async () => {
      while (Date.now() < deadline) {
        const url = page.url();
        if (/strava\.com/i.test(url) && !/\/login|\/register/i.test(url)) {
          if (await isLoggedIn(context)) return "detected" as const;
        }
        // Occasionally poke dashboard if already past login wall
        if (/\/login/i.test(url) === false && /strava\.com/i.test(url)) {
          if (await isLoggedIn(context)) return "detected" as const;
        }
        await page.waitForTimeout(1500);
      }
      throw new Error(
        `Timed out after ${Math.round(timeoutMs / 1000)}s waiting for Strava login. Re-run with --login.`,
      );
    })();

    let how: "enter" | "detected";
    if (tty) {
      rl = createInterface({ input, output });
      const enterPromise = rl
        .question("Press Enter after you are logged in… ")
        .then(() => "enter" as const);
      how = await Promise.race([enterPromise, pollPromise]);
    } else {
      how = await pollPromise;
    }

    // If Enter came first, verify session (navigate dashboard if still on login)
    if (how === "enter") {
      if (/\/login|\/register/i.test(page.url())) {
        await page.goto(DASHBOARD_URL, { waitUntil: "domcontentloaded", timeout: 60_000 });
      }
      if (!(await isLoggedIn(context))) {
        await page.goto(DASHBOARD_URL, { waitUntil: "domcontentloaded", timeout: 60_000 });
        if (!(await isLoggedIn(context))) {
          throw new Error(
            "Strava session not detected after Enter. Finish login in the browser window, then re-run --login.",
          );
        }
      }
    }

    await context.storageState({ path: storageStatePath });
    console.error(`Saved Strava storageState (cookies) to ${storageStatePath}`);
    console.error("This file is local-only — do not commit it.");
    notifyMac("thomas-scrape", "Strava session saved. Scrape can continue.");
    return storageStatePath;
  } finally {
    rl?.close();
    await context.close().catch(() => undefined);
    await browser.close().catch(() => undefined);
  }
}

export { ENV_STORAGE_STATE };
