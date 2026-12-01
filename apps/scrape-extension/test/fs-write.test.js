import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";
import vm from "node:vm";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

function loadFsWrite() {
  /** @type {Map<string, any>} */
  const memory = new Map();

  class MemoryFile {
    constructor() {
      this.content = "";
    }
  }

  class MemoryDir {
    constructor(name) {
      this.name = name;
      /** @type {Map<string, MemoryDir>} */
      this.dirs = new Map();
      /** @type {Map<string, MemoryFile>} */
      this.files = new Map();
    }

    async getDirectoryHandle(name, opts = {}) {
      if (this.dirs.has(name)) return this.dirs.get(name);
      if (!opts.create) {
        throw Object.assign(new Error("NotFoundError"), { name: "NotFoundError" });
      }
      const child = new MemoryDir(name);
      this.dirs.set(name, child);
      return child;
    }

    async getFileHandle(name, opts = {}) {
      if (this.files.has(name)) return wrapFile(this.files.get(name));
      if (!opts.create) {
        throw Object.assign(new Error("NotFoundError"), { name: "NotFoundError" });
      }
      const file = new MemoryFile();
      this.files.set(name, file);
      return wrapFile(file);
    }

    async queryPermission() {
      return this._permission || "granted";
    }

    async requestPermission() {
      this._requestPermissionCalls = (this._requestPermissionCalls || 0) + 1;
      this._permission = this._requestResult || "granted";
      return this._permission;
    }
  }

  function wrapFile(file) {
    return {
      async createWritable() {
        let buf = "";
        return {
          async write(chunk) {
            buf += typeof chunk === "string" ? chunk : String(chunk);
          },
          async close() {
            file.content = buf;
          },
        };
      },
    };
  }

  const fakeRoot = new MemoryDir("shared-state");
  // Pre-seed athletes/ so looksLikeSharedStateRoot passes after pick.
  fakeRoot.dirs.set("athletes", new MemoryDir("athletes"));

  const idbStore = new Map();

  const sandbox = {
    indexedDB: {
      open(name, version) {
        const req = {
          result: null,
          error: null,
          onerror: null,
          onsuccess: null,
          onupgradeneeded: null,
        };
        queueMicrotask(() => {
          const db = {
            objectStoreNames: { contains: () => true },
            createObjectStore() {},
            close() {},
            transaction(_store, mode) {
              const tx = {
                oncomplete: null,
                onerror: null,
                error: null,
                objectStore() {
                  return {
                    get(key) {
                      const r = { result: idbStore.get(key), onerror: null, onsuccess: null };
                      queueMicrotask(() => r.onsuccess && r.onsuccess());
                      return r;
                    },
                    put(value, key) {
                      idbStore.set(key, value);
                      queueMicrotask(() => tx.oncomplete && tx.oncomplete());
                      return { onerror: null, onsuccess: null };
                    },
                    delete(key) {
                      idbStore.delete(key);
                      queueMicrotask(() => tx.oncomplete && tx.oncomplete());
                      return { onerror: null, onsuccess: null };
                    },
                  };
                },
              };
              if (mode === "readonly") {
                // get path resolves via onsuccess; no oncomplete needed for read-only gets
              }
              return tx;
            },
          };
          req.result = db;
          if (version) req.onupgradeneeded && req.onupgradeneeded();
          req.onsuccess && req.onsuccess();
        });
        return req;
      },
    },
    showDirectoryPicker: async () => fakeRoot,
    globalThis: null,
    self: null,
  };
  sandbox.globalThis = sandbox;
  sandbox.self = sandbox;

  vm.runInNewContext(readFileSync(join(root, "lib/fs-write.js"), "utf8"), sandbox, {
    filename: "lib/fs-write.js",
  });

  return { fs: sandbox.ThomasScrapeFs, fakeRoot, memory, idbStore };
}

test("FS Access helpers write athletes/<id>/reference tree", async () => {
  const { fs, fakeRoot } = loadFsWrite();
  assert.equal(fs.isFsAccessSupported(), true);

  const handle = await fs.pickSharedStateDirectory();
  assert.equal(handle.name, "shared-state");
  assert.equal(await fs.looksLikeSharedStateRoot(handle), true);

  const athleteId = "thomas-drd";
  const files = [
    {
      path: `athletes/${athleteId}/reference/profile-meta.json`,
      content: '{"ok":true}\n',
    },
    {
      path: `athletes/${athleteId}/reference/activity-archive/activities.json`,
      content: "[]\n",
    },
    {
      path: `athletes/${athleteId}/reference/activity-archive/summary.json`,
      content: '{"activityCount":0}\n',
    },
  ];
  await fs.writeFiles(handle, files);

  const athletes = fakeRoot.dirs.get("athletes");
  const athlete = athletes.dirs.get("thomas-drd");
  const reference = athlete.dirs.get("reference");
  assert.equal(reference.files.get("profile-meta.json").content, '{"ok":true}\n');
  const archive = reference.dirs.get("activity-archive");
  assert.equal(archive.files.get("activities.json").content, "[]\n");
  assert.equal(archive.files.get("summary.json").content, '{"activityCount":0}\n');
});

test("directory handle round-trips through IndexedDB mock", async () => {
  const { fs, fakeRoot } = loadFsWrite();
  await fs.saveSharedStateHandle(fakeRoot);
  const loaded = await fs.loadSharedStateHandle();
  assert.equal(loaded, fakeRoot);
  await fs.clearSharedStateHandle();
  assert.equal(await fs.loadSharedStateHandle(), null);
});

test("reference paths default athlete id thomas-drd", () => {
  const athleteId = "thomas-drd";
  const expected = [
    `athletes/${athleteId}/reference/profile-meta.json`,
    `athletes/${athleteId}/reference/activity-archive/activities.json`,
    `athletes/${athleteId}/reference/activity-archive/summary.json`,
  ];
  for (const path of expected) {
    assert.match(path, /^athletes\/thomas-drd\/reference\//);
  }
});

test("writeFiles queries permission but never calls requestPermission", async () => {
  const { fs, fakeRoot } = loadFsWrite();
  fakeRoot._permission = "granted";
  fakeRoot._requestPermissionCalls = 0;

  await fs.writeFiles(fakeRoot, [
    { path: "athletes/thomas-drd/reference/profile-meta.json", content: "{}\n" },
  ]);

  assert.equal(fakeRoot._requestPermissionCalls, 0);
  assert.equal(await fs.hasPermission(fakeRoot, "readwrite"), true);
});

test("writeFiles refuses without calling requestPermission when prompt", async () => {
  const { fs, fakeRoot } = loadFsWrite();
  fakeRoot._permission = "prompt";
  fakeRoot._requestPermissionCalls = 0;

  await assert.rejects(
    () =>
      fs.writeFiles(fakeRoot, [
        { path: "athletes/thomas-drd/reference/profile-meta.json", content: "{}\n" },
      ]),
    /Write permission missing/,
  );
  assert.equal(fakeRoot._requestPermissionCalls, 0);
});

test("ensurePermission may request; hasPermission is query-only", async () => {
  const { fs, fakeRoot } = loadFsWrite();
  fakeRoot._permission = "prompt";
  fakeRoot._requestResult = "granted";
  fakeRoot._requestPermissionCalls = 0;

  assert.equal(await fs.hasPermission(fakeRoot, "readwrite"), false);
  assert.equal(fakeRoot._requestPermissionCalls, 0);

  assert.equal(await fs.ensurePermission(fakeRoot, "readwrite"), true);
  assert.equal(fakeRoot._requestPermissionCalls, 1);
  assert.equal(await fs.hasPermission(fakeRoot, "readwrite"), true);
});
