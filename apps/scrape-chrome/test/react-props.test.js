import assert from "node:assert/strict";
import test from "node:test";
import {
  activitiesFromReactMounts,
  collectReactMountsFromHtml,
  coerceDistanceM,
  coerceDurationS,
  coerceElevationM,
  parseActivitiesFromIntervalBody,
} from "../dist/index.js";

test("collectReactMountsFromHtml parses MediaThumbnailList data-react-props", () => {
  const html = `
    <div data-react-class="MediaThumbnailList" data-react-props='{"media":[{"activity":{"id":991,"name":"Trail AM","type":"TrailRun","start_date":"2026-01-03T08:00:00Z","distance":12345.6,"moving_time":3600,"elevGain":420}}]}'></div>
  `;
  const mounts = collectReactMountsFromHtml(html);
  assert.equal(mounts.length, 1);
  assert.equal(mounts[0].reactClass, "MediaThumbnailList");
  const rows = activitiesFromReactMounts(mounts, "test");
  assert.equal(rows.length, 1);
  assert.equal(rows[0].id, "991");
  assert.equal(rows[0].distance, 12345.6);
  assert.equal(rows[0].moving_time, 3600);
  assert.equal(rows[0].elevGain, 420);
});

test("activitiesFromReactMounts reads Microfrontend preFetchedEntries", () => {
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
  const rows = activitiesFromReactMounts(mounts);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].id, "555");
  assert.ok(rows[0].distance > 22000);
  assert.equal(rows[0].moving_time, 3900);
  assert.equal(rows[0].elevGain, 310);
  assert.equal(rows[0].deviceName, "Garmin");
});

test("parseActivitiesFromIntervalBody prefers react-props over href regex", () => {
  const body = `
    <div data-react-class="AthleteProfileHeaderMediaGrid" data-react-props="{&quot;activities&quot;:[{&quot;id&quot;:777,&quot;name&quot;:&quot;Park Run&quot;,&quot;type&quot;:&quot;Run&quot;,&quot;start_date_local&quot;:&quot;2026-01-05T07:15:00&quot;,&quot;distance&quot;:5000,&quot;moving_time&quot;:1500,&quot;total_elevation_gain&quot;:40}]}">
    </div>
    <a href="/activities/999">ignored when props present</a>
  `;
  const rows = parseActivitiesFromIntervalBody(body, "202601");
  assert.equal(rows.length, 1);
  assert.equal(rows[0].id, "777");
  assert.equal(rows[0].interval, "202601");
  assert.equal(rows[0].distance, 5000);
  assert.match(String(rows[0]._sourceHint || ""), /react|AthleteProfile|activities/i);
});

test("coerce helpers parse display strings", () => {
  assert.equal(coerceDistanceM("11.7 mi"), 11.7 * 1609.34);
  assert.equal(coerceDurationS("49:38"), 49 * 60 + 38);
  assert.equal(coerceDurationS("1h 05m"), 3900);
  assert.ok(Math.abs(coerceElevationM("246 ft") - 246 * 0.3048) < 0.01);
});
