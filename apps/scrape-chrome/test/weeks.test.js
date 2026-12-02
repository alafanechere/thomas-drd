import assert from "node:assert/strict";
import test from "node:test";
import {
  DEFAULT_MAX_ACTIVITIES,
  HARD_MAX_ACTIVITIES,
  MAX_WEEK_INTERVALS,
  SCRAPER_VERSION,
  formatWeekInterval,
  nextWeekInterval,
  parseActivitiesFromIntervalBody,
  parseWeekInterval,
  prevWeekInterval,
} from "../dist/index.js";

test("week interval labels increment / decrement like the Strava hash UI", () => {
  assert.equal(formatWeekInterval(2026, 1), "202601");
  assert.equal(formatWeekInterval(2026, 52), "202652");

  assert.deepEqual(nextWeekInterval(2026, 1), { year: 2026, week: 2 });
  assert.deepEqual(nextWeekInterval(2026, 53), { year: 2027, week: 1 });

  assert.deepEqual(prevWeekInterval(2026, 2), { year: 2026, week: 1 });
  assert.deepEqual(prevWeekInterval(2026, 1), { year: 2025, week: 53 });

  assert.deepEqual(parseWeekInterval("202601"), { year: 2026, week: 1 });
  assert.equal(parseWeekInterval("nope"), null);
});

test("parseActivitiesFromIntervalBody reads JSON models and HTML activity hrefs", () => {
  const fromJson = parseActivitiesFromIntervalBody(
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

  const fromHtml = parseActivitiesFromIntervalBody(
    `... <a href="/activities/222">x</a> ... /activities/222 ... /activities/333\\u0022 ...`,
    "202602",
  );
  assert.equal(fromHtml.map((r) => r.id).sort().join(","), "222,333");
});

test("MVP caps are documented constants", () => {
  assert.equal(DEFAULT_MAX_ACTIVITIES, 2000);
  assert.equal(HARD_MAX_ACTIVITIES, 2000);
  assert.equal(MAX_WEEK_INTERVALS, 520);
  assert.match(SCRAPER_VERSION, /chrome-cdp/);
});
