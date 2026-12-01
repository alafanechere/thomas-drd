import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";
import vm from "node:vm";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

function loadLibs(...rels) {
  const sandbox = {
    Blob: globalThis.Blob,
    TextEncoder: globalThis.TextEncoder,
    Uint8Array: globalThis.Uint8Array,
    DataView: globalThis.DataView,
  };
  sandbox.globalThis = sandbox;
  sandbox.self = sandbox;
  for (const rel of rels) {
    vm.runInNewContext(readFileSync(join(root, rel), "utf8"), sandbox, { filename: rel });
  }
  return sandbox;
}

test("normalizeSport maps Strava kinds to MVP sports", () => {
  const g = loadLibs("lib/sports.js");
  const { normalizeSport, mvpSportsIn } = g.ThomasScrapeSports;
  assert.equal(normalizeSport("TrailRun"), "trail");
  assert.equal(normalizeSport("Ride"), "cycling");
  assert.equal(JSON.stringify(mvpSportsIn(["trail", "yoga", "running"])), JSON.stringify(["trail", "running"]));
});

test("buildSummary matches packages/scrape aggregates", () => {
  const g = loadLibs("lib/sports.js", "lib/summary.js");
  const activities = [
    {
      id: "a",
      sport: "running",
      date: "2025-09-02",
      distanceM: 10000,
      durationS: 3000,
      elevationGainM: 50,
      paceSecPerKm: 300,
      geoZone: "Lyon",
    },
    {
      id: "b",
      sport: "running",
      date: "2025-09-09",
      distanceM: 5000,
      durationS: 1500,
      elevationGainM: 20,
      paceSecPerKm: 300,
      geoZone: "Lyon",
    },
  ];
  const summary = g.ThomasScrapeSummary.buildSummary(activities);
  assert.equal(summary.activityCount, 2);
  assert.equal(summary.volumeBySport.running.count, 2);
  assert.equal(summary.volumeBySport.running.distanceM, 15000);
  assert.equal(summary.avgPaceBySport.running, 300);
  // 2 activities over 8 inclusive days → 8/7 weeks → ~1.75 / week
  assert.equal(summary.frequencyPerWeek, 1.75);
  assert.equal(JSON.stringify(summary.zones), JSON.stringify(["Lyon"]));
});

test("zip contains Shared State reference paths", async () => {
  const g = loadLibs("lib/zip.js");
  const files = [
    { path: "athletes/thomas-drd/reference/profile-meta.json", content: '{"ok":true}\n' },
    {
      path: "athletes/thomas-drd/reference/activity-archive/activities.json",
      content: "[]\n",
    },
    {
      path: "athletes/thomas-drd/reference/activity-archive/summary.json",
      content: '{"activityCount":0}\n',
    },
  ];
  const blob = g.ThomasScrapeZip.buildZip(files);
  const buf = Buffer.from(await blob.arrayBuffer());
  assert.ok(buf.length > 100);
  assert.equal(buf.readUInt32LE(0), 0x04034b50);
  const asText = buf.toString("binary");
  assert.match(asText, /athletes\/thomas-drd\/reference\/profile-meta\.json/);
  assert.match(asText, /activity-archive\/activities\.json/);
  assert.match(asText, /activity-archive\/summary\.json/);
});
