const statusEl = document.getElementById("status");
const pickBtn = document.getElementById("pickBtn");
const clearBtn = document.getElementById("clearBtn");
const closeBtn = document.getElementById("closeBtn");

function setStatus(text, kind) {
  statusEl.hidden = !text;
  statusEl.textContent = text || "";
  statusEl.classList.remove("ok", "err");
  if (kind) statusEl.classList.add(kind);
}

async function refresh() {
  const fs = globalThis.ThomasScrapeFs;
  if (!fs.isFsAccessSupported()) {
    setStatus(
      "File System Access API not available in this browser. Use zip download from the extension popup instead.",
      "err",
    );
    pickBtn.disabled = true;
    return;
  }

  const handle = await fs.loadSharedStateHandle();
  if (!handle) {
    setStatus("No folder saved yet. Choose packages/shared-state.", null);
    return;
  }

  // queryPermission only — requestPermission needs a click gesture.
  const permitted = await fs.hasPermission(handle, "readwrite");
  if (!permitted) {
    setStatus(
      `Saved folder “${handle.name}” needs write permission again. Click Choose folder… (permission must be requested from a click, not on page load).`,
      null,
    );
    return;
  }

  const looksOk = await fs.looksLikeSharedStateRoot(handle);
  setStatus(
    [
      `Saved: “${handle.name}”`,
      looksOk
        ? "Looks like a Shared State root (found athletes/)."
        : "Warning: no athletes/ subfolder yet — writes will create athletes/<id>/reference/.",
      "",
      "You can close this window and scrape from the extension popup.",
    ].join("\n"),
    "ok",
  );
}

pickBtn.addEventListener("click", async () => {
  pickBtn.disabled = true;
  setStatus("Opening folder picker…", null);
  try {
    // showDirectoryPicker runs in this click — before any long await.
    const handle = await globalThis.ThomasScrapeFs.pickSharedStateDirectory();
    const looksOk = await globalThis.ThomasScrapeFs.looksLikeSharedStateRoot(handle);
    setStatus(
      [
        `Saved “${handle.name}” for future scrapes.`,
        looksOk
          ? "Found athletes/ — good."
          : "No athletes/ yet; it will be created on first write.",
        "",
        "Expected Mac path:",
        "/Users/augustin/workspace/thomas-drd/packages/shared-state",
      ].join("\n"),
      "ok",
    );
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (/abort/i.test(msg)) {
      setStatus("Picker cancelled.", null);
    } else if (/user activation|requestPermission/i.test(msg)) {
      setStatus(
        "Folder picker needs a direct click. Close this window and use Choose Shared State folder… again.",
        "err",
      );
    } else {
      setStatus(msg, "err");
    }
  } finally {
    pickBtn.disabled = false;
  }
});

clearBtn.addEventListener("click", async () => {
  await globalThis.ThomasScrapeFs.clearSharedStateHandle();
  setStatus("Cleared saved Shared State folder.", "ok");
});

closeBtn.addEventListener("click", () => {
  window.close();
});

refresh().catch((err) => setStatus(String(err), "err"));
