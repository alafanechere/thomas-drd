const DEFAULT_ATHLETE_ID = "thomas-drd";
const ATHLETE_ID_KEY = "thomasScrapeAthleteId";
const MAC_SHARED_STATE_HINT =
  "/Users/augustin/workspace/thomas-drd/packages/shared-state";

const athleteIdInput = document.getElementById("athleteId");
const maxActivitiesInput = document.getElementById("maxActivities");
const scrapeBtn = document.getElementById("scrapeBtn");
const zipBtn = document.getElementById("zipBtn");
const pickDirBtn = document.getElementById("pickDirBtn");
const statusEl = document.getElementById("status");
const tabInfo = document.getElementById("tabInfo");
const dirInfo = document.getElementById("dirInfo");

/** @type {FileSystemDirectoryHandle | null} */
let cachedSharedStateHandle = null;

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

function resultSummaryLines(athleteId, result, headline) {
  return [
    headline,
    `  athletes/${athleteId}/reference/profile-meta.json`,
    `  athletes/${athleteId}/reference/activity-archive/activities.json`,
    `  athletes/${athleteId}/reference/activity-archive/summary.json`,
    "",
    `activities: ${result.activities.length}`,
    `sports: ${(result.profileMeta.sportsDetected || []).join(", ") || "(none)"}`,
    `loggedIn: ${result.profileMeta.sessionLoggedIn === true}`,
    `sourceAthleteId: ${result.profileMeta.sourceAthleteId || "?"}`,
  ].join("\n");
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

/**
 * Resolve a writable Shared State root during the click gesture.
 * requestPermission / showDirectoryPicker must run here — before scrape awaits.
 * @returns {Promise<FileSystemDirectoryHandle>}
 */
async function ensureWritableSharedStateHandle() {
  const fs = globalThis.ThomasScrapeFs;
  if (!fs.isFsAccessSupported()) {
    throw new Error(
      "File System Access API unavailable. Use “Zip download” instead.",
    );
  }

  let handle = cachedSharedStateHandle;
  if (!handle) {
    handle = await fs.loadSharedStateHandle();
  }

  if (!handle) {
    // No saved folder: pick now while the click still has user activation.
    // Prefer the durable picker window so the action popup is not torn down mid-flow.
    await openPickDirectoryPage();
    throw new Error(
      "Choose packages/shared-state in the folder window, then click Scrape again.",
    );
  }

  const ok = await fs.ensurePermission(handle, "readwrite");
  if (!ok) {
    await openPickDirectoryPage();
    throw new Error(
      "Write permission was not granted. Re-choose the Shared State folder, then scrape again.",
    );
  }

  cachedSharedStateHandle = handle;
  return handle;
}

async function writeToSharedState(handle, athleteId, result) {
  const fs = globalThis.ThomasScrapeFs;
  const files = buildReferenceFiles(athleteId, result);
  // Permission was already granted at click start — writeFiles only queries.
  await fs.writeFiles(handle, files);
  return handle.name;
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

async function scrapeCurrentTab(maxActivities) {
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

  return response.result;
}

async function refreshDirInfo() {
  const fs = globalThis.ThomasScrapeFs;
  if (!fs?.isFsAccessSupported()) {
    dirInfo.textContent =
      "Shared State folder: FS Access API unavailable — use zip fallback.";
    cachedSharedStateHandle = null;
    return;
  }
  const handle = await fs.loadSharedStateHandle();
  cachedSharedStateHandle = handle;
  if (!handle) {
    dirInfo.textContent = `Shared State folder: not set — pick once (${MAC_SHARED_STATE_HINT})`;
    return;
  }
  dirInfo.textContent = `Shared State folder: “${handle.name}” (persisted)`;
}

async function openPickDirectoryPage() {
  // Dedicated window so showDirectoryPicker does not kill the action popup.
  const url = chrome.runtime.getURL("pages/pick-directory.html");
  await chrome.windows.create({
    url,
    type: "popup",
    width: 520,
    height: 420,
  });
}

async function init() {
  const stored = await chrome.storage.local.get(ATHLETE_ID_KEY);
  athleteIdInput.value = stored[ATHLETE_ID_KEY] || DEFAULT_ATHLETE_ID;

  await refreshDirInfo();

  const tab = await getActiveTab();
  if (!tab?.url) {
    tabInfo.textContent = "No active tab.";
    scrapeBtn.disabled = true;
    zipBtn.disabled = true;
    return;
  }
  if (isStravaAthleteUrl(tab.url)) {
    tabInfo.textContent = `Tab: ${tab.url.split("?")[0]}`;
    scrapeBtn.disabled = false;
    zipBtn.disabled = false;
  } else {
    tabInfo.textContent =
      "Open https://www.strava.com/athletes/<id> (logged in) in this tab, then click scrape.";
    scrapeBtn.disabled = true;
    zipBtn.disabled = true;
  }
}

function readForm() {
  const athleteId = sanitizeAthleteId(athleteIdInput.value);
  athleteIdInput.value = athleteId;
  const maxActivities = Math.min(
    2000,
    Math.max(1, Number(maxActivitiesInput.value) || 80),
  );
  return { athleteId, maxActivities };
}

pickDirBtn.addEventListener("click", async () => {
  try {
    await openPickDirectoryPage();
  } catch (err) {
    setStatus(err instanceof Error ? err.message : String(err), "err");
  }
});

scrapeBtn.addEventListener("click", async () => {
  const { athleteId, maxActivities } = readForm();

  scrapeBtn.disabled = true;
  zipBtn.disabled = true;

  try {
    // User activation is still valid here. requestPermission / picker must run
    // before scrape awaits (those drop transient activation).
    setStatus("Checking Shared State folder permission…", null);
    const handle = await ensureWritableSharedStateHandle();

    await chrome.storage.local.set({ [ATHLETE_ID_KEY]: athleteId });

    setStatus("Scraping… walking week intervals + feed, then writing reference/", null);
    const result = await scrapeCurrentTab(maxActivities);
    const folderName = await writeToSharedState(handle, athleteId, result);
    await refreshDirInfo();
    setStatus(
      resultSummaryLines(
        athleteId,
        result,
        `OK — wrote into “${folderName}/” (Shared State root):`,
      ),
      "ok",
    );
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (/abort/i.test(msg)) {
      setStatus("Folder picker cancelled. Pick Shared State or use Zip download.", "err");
    } else if (/user activation|requestPermission/i.test(msg)) {
      setStatus(
        "Folder permission needs a fresh click. Use “Choose Shared State folder…” then Scrape again.",
        "err",
      );
    } else {
      setStatus(msg, "err");
    }
  } finally {
    scrapeBtn.disabled = false;
    zipBtn.disabled = false;
    init();
  }
});

zipBtn.addEventListener("click", async () => {
  const { athleteId, maxActivities } = readForm();
  await chrome.storage.local.set({ [ATHLETE_ID_KEY]: athleteId });

  scrapeBtn.disabled = true;
  zipBtn.disabled = true;
  setStatus("Scraping… then zip download (fallback)", null);

  try {
    const result = await scrapeCurrentTab(maxActivities);
    const filename = await downloadZip(athleteId, result);
    setStatus(
      resultSummaryLines(
        athleteId,
        result,
        `OK — downloaded ${filename} (unzip into packages/shared-state/):`,
      ),
      "ok",
    );
  } catch (err) {
    setStatus(err instanceof Error ? err.message : String(err), "err");
  } finally {
    scrapeBtn.disabled = false;
    zipBtn.disabled = false;
    init();
  }
});

init().catch((err) => setStatus(String(err), "err"));
