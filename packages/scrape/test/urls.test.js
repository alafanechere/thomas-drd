import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  assertStravaAthleteUrl,
  parseActivityIdFromUrl,
  parseAthleteIdFromUrl,
} from "../dist/urls.js";

describe("url parsers", () => {
  it("parses athlete and activity ids", () => {
    assert.equal(parseAthleteIdFromUrl("https://www.strava.com/athletes/2675309"), "2675309");
    assert.equal(
      parseActivityIdFromUrl("https://www.strava.com/activities/9000000000"),
      "9000000000",
    );
    assert.equal(parseAthleteIdFromUrl("https://example.com/athletes/1"), null);
  });

  it("assertStravaAthleteUrl throws on bad input", () => {
    assert.equal(assertStravaAthleteUrl("https://www.strava.com/athletes/1"), "1");
    assert.throws(() => assertStravaAthleteUrl("https://www.strava.com/activities/1"));
  });
});
