import assert from "node:assert/strict";
import test from "node:test";
import {
  mergeRoutePayloads,
  pickActivityStubForUrl,
  resolveActivityPageStub,
} from "../dist/index.js";

test("pickActivityStubForUrl prefers URL id over first related activity", () => {
  const url = "https://www.strava.com/activities/19709161282";
  const picked = pickActivityStubForUrl(url, [
    { id: "17003559", name: "Related", type: "Run", start_date_local: "2026-01-01" },
    {
      id: "19709161282",
      name: "Target",
      type: "Run",
      start_date_local: "2026-01-02",
      map: { summary_polyline: "abc" },
    },
  ]);
  assert.equal(picked?.id, "19709161282");
  assert.equal(picked?.name, "Target");
});

test("pickActivityStubForUrl forces URL id when no candidate matches", () => {
  const url = "https://www.strava.com/activities/19709161282";
  const picked = pickActivityStubForUrl(url, [
    { id: "17003559", name: "Wrong", type: "Run", start_date_local: "2026-01-01" },
  ]);
  assert.equal(picked?.id, "19709161282");
  assert.equal(picked?._needsEnrich, true);
});

test("mergeRoutePayloads does not let empty stub block pageProps map", () => {
  const route = mergeRoutePayloads(
    { id: "1", map: undefined },
    { activity: { map: { summary_polyline: "poly" } } },
  );
  assert.equal(route?.summaryPolyline, "poly");
});

test("resolveActivityPageStub picks matching id from mounts + pageProps", () => {
  const url = "https://www.strava.com/activities/42";
  const stub = resolveActivityPageStub(
    url,
    [
      {
        reactClass: "Microfrontend",
        props: {
          preFetchedEntries: [{ activity: { id: 99, name: "Other", type: "Run", start_date_local: "2026-01-01" } }],
        },
      },
    ],
    {
      activity: {
        id: 42,
        name: "Main",
        type: "Run",
        start_date_local: "2026-01-03",
        map: { summary_polyline: "xyz" },
      },
    },
  );
  assert.equal(stub?.id, "42");
  assert.equal(stub?.name, "Main");
});
