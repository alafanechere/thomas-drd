import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { homedir } from "node:os";
import { join } from "node:path";
import {
  ENV_STORAGE_STATE,
  defaultStorageStatePath,
  resolveStorageStatePath,
} from "../dist/session.js";

describe("storageState path resolution", () => {
  it("defaults under ~/.config/thomas-drd (or XDG)", () => {
    const prevXdg = process.env.XDG_CONFIG_HOME;
    const prevEnv = process.env[ENV_STORAGE_STATE];
    delete process.env.XDG_CONFIG_HOME;
    delete process.env[ENV_STORAGE_STATE];
    try {
      assert.equal(
        defaultStorageStatePath(),
        join(homedir(), ".config", "thomas-drd", "strava-storage-state.json"),
      );
      assert.equal(resolveStorageStatePath(), defaultStorageStatePath());
    } finally {
      if (prevXdg === undefined) delete process.env.XDG_CONFIG_HOME;
      else process.env.XDG_CONFIG_HOME = prevXdg;
      if (prevEnv === undefined) delete process.env[ENV_STORAGE_STATE];
      else process.env[ENV_STORAGE_STATE] = prevEnv;
    }
  });

  it("prefers flag over env over default", () => {
    const prev = process.env[ENV_STORAGE_STATE];
    process.env[ENV_STORAGE_STATE] = "/tmp/from-env.json";
    try {
      assert.ok(resolveStorageStatePath("/tmp/from-flag.json").endsWith("from-flag.json"));
      assert.ok(resolveStorageStatePath().endsWith("from-env.json"));
    } finally {
      if (prev === undefined) delete process.env[ENV_STORAGE_STATE];
      else process.env[ENV_STORAGE_STATE] = prev;
    }
  });
});
