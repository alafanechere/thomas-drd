/** Content-script bridge: popup → extract on the active Strava tab. */
(function () {
  if (globalThis.__THOMAS_SCRAPE_CONTENT__) return;
  globalThis.__THOMAS_SCRAPE_CONTENT__ = true;

  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (!message || message.type !== "THOMAS_SCRAPE_REFERENCE") {
      return undefined;
    }

    const run = async () => {
      try {
        const result = await globalThis.ThomasScrapeExtract.scrapeCurrentAthletePage({
          maxActivities: message.maxActivities ?? 80,
        });
        return { ok: true, result };
      } catch (err) {
        return {
          ok: false,
          error: err instanceof Error ? err.message : String(err),
        };
      }
    };

    run().then(sendResponse);
    return true; // async response
  });
})();
