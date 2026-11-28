import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";
import { buildFixtureResult } from "../dist/fixture.js";
import { buildSummary } from "../dist/summary.js";
import { writeReferenceArchive } from "../dist/write.js";

describe("buildSummary", () => {
  it("aggregates volumes and frequency", () => {
    const activities = [
      {
        id: "a",
        sport: "running",
        date: "2025-01-01",
        distanceM: 10000,
        durationS: 3000,
        paceSecPerKm: 300,
        geoZone: "Lyon",
      },
      {
        id: "b",
        sport: "running",
        date: "2025-01-08",
        distanceM: 5000,
        durationS: 1500,
        paceSecPerKm: 300,
        geoZone: "Lyon",
      },
      {
        id: "c",
        sport: "trail",
        date: "2025-01-15",
        distanceM: 20000,
        durationS: 8000,
        elevationGainM: 1000,
        geoZone: "Vercors",
      },
    ];
    const summary = buildSummary(activities);
    assert.equal(summary.activityCount, 3);
    assert.equal(summary.volumeBySport.running?.distanceM, 15000);
    assert.equal(summary.volumeBySport.trail?.elevationGainM, 1000);
    assert.equal(summary.avgPaceBySport.running, 300);
    assert.deepEqual(summary.mvpSportsPresent, ["trail", "running"]);
    assert.deepEqual(summary.zones, ["Lyon", "Vercors"]);
    assert.equal(summary.frequencyPerWeek, 1.4);
  });
});

describe("writeReferenceArchive", () => {
  it("writes only reference/ files matching Shared State layout", async () => {
    const root = await mkdtemp(join(tmpdir(), "thomas-scrape-"));
    const athleteDir = join(root, "athletes", "_example");
    try {
      const result = await buildFixtureResult({
        url: "https://www.strava.com/athletes/0",
        sourceAthleteId: "0",
      });
      const paths = await writeReferenceArchive({ athleteDir, result });

      const meta = JSON.parse(await readFile(paths.profileMetaPath, "utf8"));
      const activities = JSON.parse(await readFile(paths.activitiesPath, "utf8"));
      const summary = JSON.parse(await readFile(paths.summaryPath, "utf8"));

      assert.equal(meta.scrapeMode, "fixture");
      assert.ok(meta.sportsDetected.includes("running"));
      assert.ok(Array.isArray(activities));
      assert.ok(activities.length >= 8);
      assert.equal(summary.activityCount, activities.length);
      assert.ok(paths.profileMetaPath.endsWith("reference/profile-meta.json"));
      assert.ok(paths.activitiesPath.endsWith("reference/activity-archive/activities.json"));
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });
});
