import { chromium, type Browser, type BrowserContext, type Page } from "playwright";

export interface ConnectOptions {
  /** CDP HTTP endpoint, e.g. http://127.0.0.1:9222 */
  cdpUrl?: string;
}

export interface ConnectedChrome {
  browser: Browser;
  context: BrowserContext;
  page: Page;
}

/**
 * Attach Playwright to an already-running Chrome that was started with
 * `--remote-debugging-port=9222` (and ideally a dedicated user-data-dir).
 *
 * Does NOT launch Chromium and does NOT automate Google OAuth.
 */
export async function connectOverCdp(options: ConnectOptions = {}): Promise<ConnectedChrome> {
  const cdpUrl = options.cdpUrl ?? process.env.CHROME_CDP_URL ?? "http://127.0.0.1:9222";

  let browser: Browser;
  try {
    browser = await chromium.connectOverCDP(cdpUrl);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    throw new Error(
      `Could not connect to Chrome via CDP at ${cdpUrl}.\n` +
        `Start Chrome with remote debugging first (see apps/scrape-chrome/README.md).\n` +
        `Underlying error: ${msg}`,
    );
  }

  const contexts = browser.contexts();
  const context = contexts[0] ?? (await browser.newContext());
  const pages = context.pages();
  const page = pages[0] ?? (await context.newPage());

  return { browser, context, page };
}

/** Disconnect Playwright from Chrome without closing the user's Chrome windows. */
export async function disconnectChrome(browser: Browser): Promise<void> {
  await browser.close();
}
