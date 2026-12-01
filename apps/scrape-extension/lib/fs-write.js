/**
 * File System Access API helpers for writing Shared State reference/ trees.
 * Directory handles persist in IndexedDB (Chrome) so the user picks once.
 */
(function (global) {
  const DB_NAME = "thomas-scrape-fs";
  const DB_VERSION = 1;
  const STORE = "handles";
  const HANDLE_KEY = "sharedStateRoot";

  function openDb() {
    return new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onerror = () => reject(req.error || new Error("IndexedDB open failed"));
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE)) {
          db.createObjectStore(STORE);
        }
      };
      req.onsuccess = () => resolve(req.result);
    });
  }

  async function idbGet(key) {
    const db = await openDb();
    try {
      return await new Promise((resolve, reject) => {
        const tx = db.transaction(STORE, "readonly");
        const req = tx.objectStore(STORE).get(key);
        req.onerror = () => reject(req.error);
        req.onsuccess = () => resolve(req.result ?? null);
      });
    } finally {
      db.close();
    }
  }

  async function idbSet(key, value) {
    const db = await openDb();
    try {
      await new Promise((resolve, reject) => {
        const tx = db.transaction(STORE, "readwrite");
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
        tx.objectStore(STORE).put(value, key);
      });
    } finally {
      db.close();
    }
  }

  async function idbDelete(key) {
    const db = await openDb();
    try {
      await new Promise((resolve, reject) => {
        const tx = db.transaction(STORE, "readwrite");
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
        tx.objectStore(STORE).delete(key);
      });
    } finally {
      db.close();
    }
  }

  function isFsAccessSupported() {
    return typeof global.showDirectoryPicker === "function";
  }

  /**
   * Query-only. Safe after awaits (no user activation required).
   * @param {FileSystemDirectoryHandle} handle
   * @param {"read" | "readwrite"} mode
   */
  async function hasPermission(handle, mode = "readwrite") {
    return (await handle.queryPermission({ mode })) === "granted";
  }

  /**
   * May call requestPermission — must run during a user gesture
   * (click handler), before long awaits that drop transient activation.
   * @param {FileSystemDirectoryHandle} handle
   * @param {"read" | "readwrite"} mode
   */
  async function ensurePermission(handle, mode = "readwrite") {
    const opts = { mode };
    if ((await handle.queryPermission(opts)) === "granted") return true;
    if ((await handle.requestPermission(opts)) === "granted") return true;
    return false;
  }

  async function saveSharedStateHandle(handle) {
    await idbSet(HANDLE_KEY, handle);
  }

  async function loadSharedStateHandle() {
    const handle = await idbGet(HANDLE_KEY);
    if (!handle || typeof handle.queryPermission !== "function") return null;
    return handle;
  }

  async function clearSharedStateHandle() {
    await idbDelete(HANDLE_KEY);
  }

  /**
   * Pick the Shared State workspace root (folder that contains `athletes/`).
   * Example Mac path: /Users/augustin/workspace/thomas-drd/packages/shared-state
   * @returns {Promise<FileSystemDirectoryHandle>}
   */
  async function pickSharedStateDirectory() {
    if (!isFsAccessSupported()) {
      throw new Error(
        "File System Access API unavailable. Use Chrome, or fall back to zip download.",
      );
    }
    const handle = await global.showDirectoryPicker({
      id: "thomas-shared-state",
      mode: "readwrite",
      startIn: "documents",
    });
    await saveSharedStateHandle(handle);
    return handle;
  }

  /**
   * Resolve nested directory path, creating intermediate dirs as needed.
   * @param {FileSystemDirectoryHandle} root
   * @param {string[]} parts
   */
  async function getOrCreateDir(root, parts) {
    let dir = root;
    for (const part of parts) {
      if (!part || part === "." || part === "..") {
        throw new Error(`Invalid path segment: ${part}`);
      }
      dir = await dir.getDirectoryHandle(part, { create: true });
    }
    return dir;
  }

  /**
   * Write UTF-8 text file under root at relative POSIX path.
   * @param {FileSystemDirectoryHandle} root
   * @param {string} relativePath
   * @param {string} content
   */
  async function writeTextFile(root, relativePath, content) {
    const normalized = relativePath.replace(/\\/g, "/").replace(/^\/+/, "");
    const parts = normalized.split("/").filter(Boolean);
    if (parts.length === 0) throw new Error("Empty file path");
    const fileName = parts.pop();
    const dir = await getOrCreateDir(root, parts);
    const fileHandle = await dir.getFileHandle(fileName, { create: true });
    const writable = await fileHandle.createWritable();
    try {
      await writable.write(content);
    } finally {
      await writable.close();
    }
  }

  /**
   * Write files. Does NOT call requestPermission (that needs a user gesture).
   * Caller must ensurePermission / pick during the click that starts the scrape.
   * @param {FileSystemDirectoryHandle} root — Shared State workspace (contains athletes/)
   * @param {Array<{ path: string, content: string }>} files — paths relative to workspace root
   */
  async function writeFiles(root, files) {
    const ok = await hasPermission(root, "readwrite");
    if (!ok) {
      throw new Error(
        "Write permission missing for Shared State folder. Click “Choose Shared State folder…” or Scrape again to re-grant while the click is still active.",
      );
    }
    for (const file of files) {
      await writeTextFile(root, file.path, file.content);
    }
  }

  /**
   * Soft check: does the picked root look like Shared State (has athletes/)?
   * @param {FileSystemDirectoryHandle} root
   */
  async function looksLikeSharedStateRoot(root) {
    try {
      await root.getDirectoryHandle("athletes", { create: false });
      return true;
    } catch {
      return false;
    }
  }

  global.ThomasScrapeFs = {
    HANDLE_KEY,
    isFsAccessSupported,
    hasPermission,
    ensurePermission,
    saveSharedStateHandle,
    loadSharedStateHandle,
    clearSharedStateHandle,
    pickSharedStateDirectory,
    writeTextFile,
    writeFiles,
    looksLikeSharedStateRoot,
    getOrCreateDir,
  };
})(typeof globalThis !== "undefined" ? globalThis : self);
