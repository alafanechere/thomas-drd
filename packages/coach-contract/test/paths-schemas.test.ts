import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  COACH_READ_PATHS,
  COACH_WRITE_PATHS,
  resolveAthletePaths,
} from "../src/paths.js";
import { PresentCursorSchema } from "../src/schemas/present-cursor.js";
import { ActivityMetaSchema } from "../src/schemas/activity-meta.js";
import { MVP_SPORTS } from "../src/schemas/mvp-sports.js";

describe("Coach I/O paths + schemas (#7)", () => {
  it("resolves athlete Shared State paths", () => {
    const paths = resolveAthletePaths("/state", "alice");
    assert.equal(paths.athleteRoot, "/state/athletes/alice");
    assert.equal(
      paths.lifeEvents,
      "/state/athletes/alice/timeline/life-events.json",
    );
    assert.equal(paths.coachPlan, "/state/athletes/alice/coach/plan.md");
    assert.ok(COACH_READ_PATHS.includes("goals/current.md"));
    assert.ok(COACH_WRITE_PATHS.includes("timeline/life-events.json"));
  });

  it("validates present cursor and activity meta", () => {
    assert.deepEqual(PresentCursorSchema.parse({ date: "2026-11-28" }), {
      date: "2026-11-28",
    });
    assert.throws(() => PresentCursorSchema.parse({ date: "28-11-2026" }));
    const meta = ActivityMetaSchema.parse({
      id: "x",
      sport: "hiking",
      start: "2026-05-01T10:00:00Z",
      date: "2026-05-01",
      title: "Col",
      lifeEventId: "le-1",
    });
    assert.equal(meta.sport, "hiking");
    assert.deepEqual([...MVP_SPORTS], [
      "trail",
      "running",
      "hiking",
      "cycling",
    ]);
  });
});
