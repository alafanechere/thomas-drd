import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import {
  mkdtempSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
  existsSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  assignPhotosToActivity,
  defaultBankRoot,
  loadCatalog,
  queryBank,
  selectPhotos,
  MVP_SPORTS,
} from "../dist/index.js";

describe("@thomas-drd/photos bank", () => {
  it("ships a catalog with all MVP sports", () => {
    const catalog = loadCatalog();
    assert.equal(catalog.version, 1);
    assert.ok(catalog.photos.length >= 8);
    for (const sport of MVP_SPORTS) {
      assert.ok(
        catalog.photos.some((p) => p.sport === sport),
        `missing sport ${sport}`,
      );
    }
    for (const photo of catalog.photos) {
      assert.notEqual(photo.source, "ai");
      assert.ok(
        photo.source === "solid-placeholder" || photo.source === "stock",
      );
      assert.ok(
        existsSync(
          join(defaultBankRoot(), photo.sport, photo.terrain, photo.filename),
        ),
      );
    }
  });

  it("queries by sport and terrain", () => {
    const mountain = queryBank({ sport: "trail", terrain: "mountain" });
    assert.ok(mountain.length >= 1);
    assert.ok(mountain.every((e) => e.sport === "trail" && e.terrain === "mountain"));
  });

  it("selects deterministically for a seed", () => {
    const a = selectPhotos({ sport: "cycling", count: 2, seed: "act-1" });
    const b = selectPhotos({ sport: "cycling", count: 2, seed: "act-1" });
    assert.deepEqual(
      a.map((p) => p.id),
      b.map((p) => p.id),
    );
  });
});

describe("assignPhotosToActivity", () => {
  /** @type {string} */
  let root;

  before(() => {
    root = mkdtempSync(join(tmpdir(), "photos-assign-"));
  });

  after(() => {
    rmSync(root, { recursive: true, force: true });
  });

  it("copies photos and updates meta.json", () => {
    const activityDir = join(root, "athletes", "demo", "timeline", "activities", "act-42");
    mkdirSync(activityDir, { recursive: true });
    writeFileSync(
      join(activityDir, "meta.json"),
      JSON.stringify({ sport: "hiking", title: "Coast loop" }, null, 2),
    );

    const result = assignPhotosToActivity({
      activityDir,
      sport: "hiking",
      terrain: "coastal",
      count: 1,
      seed: "act-42",
    });

    assert.equal(result.photos.length, 1);
    assert.equal(result.metaUpdated, true);
    assert.ok(existsSync(join(activityDir, result.photos[0].path)));

    const meta = JSON.parse(readFileSync(join(activityDir, "meta.json"), "utf8"));
    assert.equal(meta.sport, "hiking");
    assert.equal(meta.title, "Coast loop");
    assert.equal(meta.photos.length, 1);
    assert.equal(meta.photos[0].id, result.photos[0].id);
    assert.match(meta.photos[0].path, /^photos\//);
  });

  it("falls back to sport-only when terrain missing", () => {
    const activityDir = join(root, "act-fallback");
    mkdirSync(activityDir, { recursive: true });

    const result = assignPhotosToActivity({
      activityDir,
      sport: "running",
      terrain: "alpine", // no running/alpine in bank
      count: 1,
      seed: "fallback",
      updateMeta: true,
    });

    assert.equal(result.photos.length, 1);
    assert.equal(result.photos[0].sport, "running");
  });
});
