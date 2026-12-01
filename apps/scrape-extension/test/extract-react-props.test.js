import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";
import vm from "node:vm";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

function loadExtract() {
  const sandbox = {
    location: { href: "https://www.strava.com/athletes/63462279", pathname: "/athletes/63462279" },
    document: {
      getElementById: () => null,
      querySelector: () => null,
      querySelectorAll: () => [],
    },
    window: { scrollBy() {}, scrollTo() {}, innerHeight: 800 },
    setTimeout,
    fetch: async () => ({ ok: false, status: 500, text: async () => "" }),
  };
  sandbox.globalThis = sandbox;
  sandbox.self = sandbox;
  for (const rel of ["lib/sports.js", "lib/summary.js", "lib/extract.js"]) {
    vm.runInNewContext(readFileSync(join(root, rel), "utf8"), sandbox, { filename: rel });
  }
  return sandbox.ThomasScrapeExtract;
}

test("collectReactMountsFromHtml parses MediaThumbnailList data-react-props", () => {
  const ex = loadExtract();
  const html = `
    <div data-react-class="MediaThumbnailList" data-react-props='{"media":[{"activity":{"id":991,"name":"Trail AM","type":"TrailRun","start_date":"2026-01-03T08:00:00Z","distance":12345.6,"moving_time":3600,"elevGain":420}}]}'></div>
  `;
  const mounts = ex.collectReactMountsFromHtml(html);
  assert.equal(mounts.length, 1);
  assert.equal(mounts[0].reactClass, "MediaThumbnailList");
  const rows = ex.activitiesFromReactMounts(mounts, "test");
  assert.equal(rows.length, 1);
  assert.equal(rows[0].id, "991");
  assert.equal(rows[0].distance, 12345.6);
  assert.equal(rows[0].moving_time, 3600);
  assert.equal(rows[0].elevGain, 420);
});

test("activitiesFromReactMounts reads Microfrontend preFetchedEntries", () => {
  const ex = loadExtract();
  const mounts = [
    {
      reactClass: "Microfrontend",
      props: {
        name: "strava_feed",
        path: "./App",
        preFetchedEntries: [
          {
            activity: {
              id: 555,
              name: "Evening Ride",
              type: "Ride",
              startDate: "2026-01-04T18:30:00",
              stats: { distance: "22.1 km", time: "1h 05m", elevation: "310 m" },
              map: { summary_polyline: "abc" },
              deviceName: "Garmin",
            },
          },
        ],
      },
    },
  ];
  const rows = ex.activitiesFromReactMounts(mounts);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].id, "555");
  assert.ok(rows[0].distance > 22000);
  assert.equal(rows[0].moving_time, 3900);
  assert.equal(rows[0].elevGain, 310);
  assert.equal(rows[0].deviceName, "Garmin");
});

test("parseActivitiesFromIntervalBody prefers react-props over href regex", () => {
  const ex = loadExtract();
  const body = `
    <div data-react-class="AthleteProfileHeaderMediaGrid" data-react-props="{&quot;activities&quot;:[{&quot;id&quot;:777,&quot;name&quot;:&quot;Park Run&quot;,&quot;type&quot;:&quot;Run&quot;,&quot;start_date_local&quot;:&quot;2026-01-05T07:15:00&quot;,&quot;distance&quot;:5000,&quot;moving_time&quot;:1500,&quot;total_elevation_gain&quot;:40}]}">
    </div>
    <a href="/activities/999">ignored when props present</a>
  `;
  const rows = ex.parseActivitiesFromIntervalBody(body, "202601");
  assert.equal(rows.length, 1);
  assert.equal(rows[0].id, "777");
  assert.equal(rows[0].interval, "202601");
  assert.equal(rows[0].distance, 5000);
  assert.match(String(rows[0]._sourceHint || ""), /react|AthleteProfile|activities/i);
});

test("coerce helpers parse display strings", () => {
  const ex = loadExtract();
  assert.equal(ex.coerceDistanceM("11.7 mi"), 11.7 * 1609.34);
  assert.equal(ex.coerceDurationS("49:38"), 49 * 60 + 38);
  assert.equal(ex.coerceDurationS("1h 05m"), 3900);
  assert.ok(Math.abs(ex.coerceElevationM("246 ft") - 246 * 0.3048) < 0.01);
});

test("activityIsComplete skips enrich when sport/date/stats present", () => {
  const ex = loadExtract();
  assert.equal(
    ex.activityIsComplete({
      id: "strava-1",
      sport: "running",
      date: "2026-01-05",
      title: "x",
      distanceM: 5000,
    }),
    true,
  );
  assert.equal(
    ex.activityIsComplete({
      id: "strava-1",
      sport: "unknown",
      date: "1970-01-01",
    }),
    false,
  );
});

test("scraper version bumped for react-props path", () => {
  const ex = loadExtract();
  assert.match(ex.SCRAPER_VERSION, /^0\.4/);
});
