const DEFAULT_ATHLETE_ID = "thomas-drd";
const ATHLETE_ID_KEY = "thomasScrapeAthleteId";

const athleteIdInput = document.getElementById("athleteId");
const maxActivitiesInput = document.getElementById("maxActivities");
const scrapeBtn = document.getElementById("scrapeBtn");
const statusEl = document.getElementById("status");
const tabInfo = document.getElementById("tabInfo");

function setStatus(text, kind) {
  statusEl.hidden = !text;
  statusEl.textContent = text || "";
  statusEl.classList.remove("ok", "err");
  if (kind) statusEl.classList.add(kind);
}

function sanitizeAthleteId(raw) {
  const id = String(raw || "")
    .trim()
    .replace(/[^a-zA-Z0-9._-]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return id || DEFAULT_ATHLETE_ID;
}

function pretty(obj) {
  return JSON.stringify(obj, null, 2) + "\n";
}

function buildReferenceFiles(athleteId, result) {
  const root = `athletes/${athleteId}/reference`;
  return [
    {
      path: `${root}/profile-meta.json`,
      content: pretty(result.profileMeta),
    },
    {
      path: `${root}/activity-archive/activities.json`,
      content: pretty(result.activities),
    },
    {
      path: `${root}/activity-archive/summary.json`,
      content: pretty(result.summary),
    },
  ];
}

async function downloadZip(athleteId, result) {
  const files = buildReferenceFiles(athleteId, result);
  const blob = globalThis.ThomasScrapeZip.buildZip(files);
  const url = URL.createObjectURL(blob);
  const filename = `${athleteId}-reference.zip`;
  try {
    await chrome.downloads.download({
      url,
      filename,
      saveAs: true,
    });
  } finally {
    setTimeout(() => URL.revokeObjectURL(url), 30_000);
  }
  return filename;
}

async function getActiveTab() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  return tab;
}

function isStravaAthleteUrl(url) {
  try {
    const u = new URL(url);
    return /(^|\.)strava\.com$/i.test(u.hostname) && /\/athletes\/\d+/i.test(u.pathname);
  } catch {
    return false;
  }
}

async function ensureContentScripts(tabId) {
  // Re-inject so scrape works even if the tab was open before the extension loaded.
  await chrome.scripting.executeScript({
    target: { tabId },
    files: [
      "lib/sports.js",
      "lib/summary.js",
      "lib/extract.js",
      "content/content.js",
    ],
  });
}

async function init() {
  const stored = await chrome.storage.local.get(ATHLETE_ID_KEY);
  athleteIdInput.value = stored[ATHLETE_ID_KEY] || DEFAULT_ATHLETE_ID;

  const tab = await getActiveTab();
  if (!tab?.url) {
    tabInfo.textContent = "No active tab.";
    scrapeBtn.disabled = true;
    return;
  }
  if (isStravaAthleteUrl(tab.url)) {
    tabInfo.textContent = `Tab: ${tab.url.split("?")[0]}`;
    scrapeBtn.disabled = false;
  } else {
    tabInfo.textContent =
      "Open https://www.strava.com/athletes/<id> (logged in) in this tab, then click scrape.";
    scrapeBtn.disabled = true;
  }
}

scrapeBtn.addEventListener("click", async () => {
  const athleteId = sanitizeAthleteId(athleteIdInput.value);
  athleteIdInput.value = athleteId;
  await chrome.storage.local.set({ [ATHLETE_ID_KEY]: athleteId });

  const maxActivities = Math.min(
    2000,
    Math.max(1, Number(maxActivitiesInput.value) || 80),
  );

  scrapeBtn.disabled = true;
  setStatus("Scraping… walking week intervals + feed, then enriching activities", null);

  try {
    const tab = await getActiveTab();
    if (!tab?.id || !isStravaAthleteUrl(tab.url || "")) {
      throw new Error("Active tab must be a Strava athlete profile.");
    }

    await ensureContentScripts(tab.id);

    const response = await chrome.tabs.sendMessage(tab.id, {
      type: "THOMAS_SCRAPE_REFERENCE",
      maxActivities,
    });

    if (!response?.ok) {
      throw new Error(response?.error || "Scrape failed with no error detail.");
    }

    const { result } = response;
    const filename = await downloadZip(athleteId, result);

    setStatus(
      [
        `OK — downloaded ${filename}`,
        `Drop into packages/shared-state/ so paths become:`,
        `  athletes/${athleteId}/reference/profile-meta.json`,
        `  athletes/${athleteId}/reference/activity-archive/activities.json`,
        `  athletes/${athleteId}/reference/activity-archive/summary.json`,
        "",
        `activities: ${result.activities.length}`,
        `sports: ${(result.profileMeta.sportsDetected || []).join(", ") || "(none)"}`,
        `loggedIn: ${result.profileMeta.sessionLoggedIn === true}`,
        `sourceAthleteId: ${result.profileMeta.sourceAthleteId || "?"}`,
      ].join("\n"),
      "ok",
    );
  } catch (err) {
    setStatus(err instanceof Error ? err.message : String(err), "err");
  } finally {
    scrapeBtn.disabled = false;
    init();
  }
});

init().catch((err) => setStatus(String(err), "err"));
