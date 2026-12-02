import assert from "node:assert/strict";
import { access, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { writeChromeReference } from "../dist/index.js";

test("writeChromeReference writes Viewer archive + raw + routes", async () => {
  const root = await mkdtemp(join(tmpdir(), "scrape-chrome-"));
  const athleteDir = join(root, "athletes", "thomas-drd");
  try {
    const paths = await writeChromeReference({
      athleteDir,
      result: {
        profileMeta: {
          url: "https://www.strava.com/athletes/63462279",
          scrapedAt: "2026-12-02T00:00:00.000Z",
          sportsDetected: ["running"],
          zones: [],
          scrapeMode: "chrome-cdp",
        },
        activities: [
          {
            id: "strava-42",
            sport: "running",
            date: "2026-01-02",
            title: "Test",
            distanceM: 5000,
          },
        ],
        summary: { activityCount: 1, volumeBySport: {}, frequencyPerWeek: 1, avgPaceBySport: {} },
      },
      rawDumps: [
        {
          activityId: "42",
          sourceUrl: "https://www.strava.com/activities/42",
          scrapedAt: "2026-12-02T00:00:00.000Z",
          route: { summaryPolyline: "abc", map: { summary_polyline: "abc" } },
          archiveRow: {
            id: "strava-42",
            sport: "running",
            date: "2026-01-02",
          },
        },
      ],
    });

    assert.ok(paths.profileMetaPath.endsWith("reference/profile-meta.json"));
    assert.ok(paths.activitiesPath.endsWith("reference/activity-archive/activities.json"));
    assert.ok(paths.summaryPath.endsWith("reference/activity-archive/summary.json"));
    assert.equal(paths.rawWritten, 1);
    assert.equal(paths.routesWritten, 1);

    const activities = JSON.parse(await readFile(paths.activitiesPath, "utf8"));
    assert.equal(activities.length, 1);
    assert.equal(activities[0].id, "strava-42");

    const meta = JSON.parse(await readFile(paths.profileMetaPath, "utf8"));
    assert.equal(meta.rawDumpsCount, 1);
    assert.equal(meta.routesWrittenCount, 1);

    const raw = JSON.parse(
      await readFile(join(paths.rawDir, "42.json"), "utf8"),
    );
    assert.equal(raw.activityId, "42");
    assert.equal(raw.route.summaryPolyline, "abc");

    const route = JSON.parse(
      await readFile(join(paths.routesDir, "42.json"), "utf8"),
    );
    assert.equal(route.summaryPolyline, "abc");

    const layout = await readFile(paths.layoutDocPath, "utf8");
    assert.match(layout, /activity-archive\/raw/);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("writeChromeReference clears stale raw/routes so counts reconcile", async () => {
  const root = await mkdtemp(join(tmpdir(), "scrape-chrome-stale-"));
  const athleteDir = join(root, "athletes", "thomas-drd");
  const rawDir = join(athleteDir, "reference", "activity-archive", "raw");
  const routesDir = join(athleteDir, "reference", "activity-archive", "routes");
  try {
    await mkdir(rawDir, { recursive: true });
    await mkdir(routesDir, { recursive: true });
    await writeFile(join(rawDir, "17003559.json"), "{}\n", "utf8");
    await writeFile(join(routesDir, "old.json"), "{}\n", "utf8");

    const paths = await writeChromeReference({
      athleteDir,
      result: {
        profileMeta: {
          url: "https://www.strava.com/athletes/63462279",
          scrapedAt: "2026-12-02T00:00:00.000Z",
          sportsDetected: [],
          zones: [],
          scrapeMode: "chrome-cdp",
          rawDumpsCount: 999,
        },
        activities: [],
        summary: { activityCount: 0, volumeBySport: {}, frequencyPerWeek: 0, avgPaceBySport: {} },
      },
      rawDumps: [
        {
          activityId: "19709161282",
          sourceUrl: "https://www.strava.com/activities/19709161282",
          scrapedAt: "2026-12-02T00:00:00.000Z",
          route: null,
        },
      ],
    });

    assert.equal(paths.rawWritten, 1);
    assert.equal(paths.routesWritten, 0);
    await readFile(join(paths.rawDir, "19709161282.json"), "utf8");
    await assert.rejects(() => access(join(paths.rawDir, "17003559.json")));
    await assert.rejects(() => access(join(paths.routesDir, "old.json")));
    const meta = JSON.parse(await readFile(paths.profileMetaPath, "utf8"));
    assert.equal(meta.rawDumpsCount, 1);
    assert.equal(meta.routesWrittenCount, 0);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
