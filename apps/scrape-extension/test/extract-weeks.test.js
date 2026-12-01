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
    document: { getElementById: () => null, querySelectorAll: () => [] },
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

function assertWeek(actual, year, week) {
  // vm sandbox objects are cross-realm — compare fields, not deepEqual.
  assert.equal(actual.year, year);
  assert.equal(actual.week, week);
}

test("week interval labels increment / decrement like the Strava hash UI", () => {
  const ex = loadExtract();
  assert.equal(ex.formatWeekInterval(2026, 1), "202601");
  assert.equal(ex.formatWeekInterval(2026, 52), "202652");

  assertWeek(ex.nextWeekInterval(2026, 1), 2026, 2);
  assertWeek(ex.nextWeekInterval(2026, 53), 2027, 1);

  assertWeek(ex.prevWeekInterval(2026, 2), 2026, 1);
  assertWeek(ex.prevWeekInterval(2026, 1), 2025, 53);

  assertWeek(ex.parseWeekInterval("202601"), 2026, 1);
  assert.equal(ex.parseWeekInterval("nope"), null);
});

test("parseActivitiesFromIntervalBody reads JSON models and HTML activity hrefs", () => {
  const ex = loadExtract();

  const fromJson = ex.parseActivitiesFromIntervalBody(
    JSON.stringify({
      models: [
        {
          id: 111,
          name: "Morning Run",
          sport_type: "Run",
          start_date_local: "2026-01-05T07:00:00",
          distance_raw: 5000,
          moving_time_raw: 1500,
        },
      ],
    }),
    "202601",
  );
  assert.equal(fromJson.length, 1);
  assert.equal(fromJson[0].id, "111");
  assert.equal(fromJson[0].interval, "202601");
  assert.equal(fromJson[0].distance, 5000);

  const fromHtml = ex.parseActivitiesFromIntervalBody(
    `... <a href="/activities/222">x</a> ... /activities/222 ... /activities/333\\u0022 ...`,
    "202602",
  );
  assert.equal(fromHtml.map((r) => r.id).sort().join(","), "222,333");
});

test("MVP caps are documented constants", () => {
  const ex = loadExtract();
  assert.equal(ex.MAX_ACTIVITIES, 80);
  assert.equal(ex.HARD_MAX_ACTIVITIES, 2000);
  assert.equal(ex.MAX_WEEK_INTERVALS, 52);
  assert.match(ex.SCRAPER_VERSION, /^0\.2/);
});
