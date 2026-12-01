import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { homedir } from "node:os";
import { join } from "node:path";
import {
  ENV_STORAGE_STATE,
  ENV_CHROME_PROFILE,
  ENV_CDP_URL,
  defaultStorageStatePath,
  defaultChromeProfileDir,
  defaultCdpUrl,
  resolveStorageStatePath,
  resolveChromeProfileDir,
  resolveCdpUrl,
} from "../dist/session.js";

describe("storageState / Chrome CDP path resolution", () => {
  it("defaults under ~/.config/thomas-drd (or XDG)", () => {
    const prev = {
      xdg: process.env.XDG_CONFIG_HOME,
      state: process.env[ENV_STORAGE_STATE],
      profile: process.env[ENV_CHROME_PROFILE],
      cdp: process.env[ENV_CDP_URL],
    };
    delete process.env.XDG_CONFIG_HOME;
    delete process.env[ENV_STORAGE_STATE];
    delete process.env[ENV_CHROME_PROFILE];
    delete process.env[ENV_CDP_URL];
    try {
      const root = join(homedir(), ".config", "thomas-drd");
      assert.equal(defaultStorageStatePath(), join(root, "strava-storage-state.json"));
      assert.equal(defaultChromeProfileDir(), join(root, "chrome-profile"));
      assert.equal(defaultCdpUrl(), "http://127.0.0.1:9222");
      assert.equal(resolveStorageStatePath(), defaultStorageStatePath());
      assert.equal(resolveChromeProfileDir(), defaultChromeProfileDir());
      assert.equal(resolveCdpUrl(), defaultCdpUrl());
    } finally {
      restore("XDG_CONFIG_HOME", prev.xdg);
      restore(ENV_STORAGE_STATE, prev.state);
      restore(ENV_CHROME_PROFILE, prev.profile);
      restore(ENV_CDP_URL, prev.cdp);
    }
  });

  it("prefers flag over env over default", () => {
    const prevState = process.env[ENV_STORAGE_STATE];
    const prevProfile = process.env[ENV_CHROME_PROFILE];
    const prevCdp = process.env[ENV_CDP_URL];
    process.env[ENV_STORAGE_STATE] = "/tmp/from-env.json";
    process.env[ENV_CHROME_PROFILE] = "/tmp/chrome-env";
    process.env[ENV_CDP_URL] = "http://127.0.0.1:9333";
    try {
      assert.ok(resolveStorageStatePath("/tmp/from-flag.json").endsWith("from-flag.json"));
      assert.ok(resolveStorageStatePath().endsWith("from-env.json"));
      assert.ok(resolveChromeProfileDir("/tmp/chrome-flag").endsWith("chrome-flag"));
      assert.equal(resolveCdpUrl("http://127.0.0.1:9444"), "http://127.0.0.1:9444");
      assert.equal(resolveCdpUrl(), "http://127.0.0.1:9333");
    } finally {
      restore(ENV_STORAGE_STATE, prevState);
      restore(ENV_CHROME_PROFILE, prevProfile);
      restore(ENV_CDP_URL, prevCdp);
    }
  });
});

function restore(key, value) {
  if (value === undefined) delete process.env[key];
  else process.env[key] = value;
}
