import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { isMvpSport, mvpSportsIn, normalizeSport } from "../dist/sports.js";

describe("normalizeSport", () => {
  it("maps Strava sport types to MVP labels", () => {
    assert.equal(normalizeSport("Run"), "running");
    assert.equal(normalizeSport("TrailRun"), "trail");
    assert.equal(normalizeSport("Ride"), "cycling");
    assert.equal(normalizeSport("GravelRide"), "cycling");
    assert.equal(normalizeSport("Hike"), "hiking");
  });

  it("preserves unknown sports lowercase", () => {
    assert.equal(normalizeSport("AlpineSki"), "alpineski");
  });
});

describe("mvpSportsIn", () => {
  it("filters and orders MVP sports", () => {
    assert.deepEqual(mvpSportsIn(["cycling", "yoga", "trail", "running"]), [
      "trail",
      "running",
      "cycling",
    ]);
    assert.equal(isMvpSport("hiking"), true);
    assert.equal(isMvpSport("swim"), false);
  });
});
