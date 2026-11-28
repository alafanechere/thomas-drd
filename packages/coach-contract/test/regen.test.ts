import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  activityRegenDecision,
  buildRegenPlanStub,
  partitionLifeEventsByPresentCursor,
  partitionTimelineByPresentCursor,
  REGEN_RULES,
} from "../src/regen/rules.js";
import type { ActivityMeta } from "../src/schemas/activity-meta.js";
import type { LifeEvent } from "../src/schemas/life-events.js";

const metas: ActivityMeta[] = [
  {
    id: "a1",
    sport: "running",
    start: "2026-01-01T08:00:00Z",
    date: "2026-01-01",
    title: "Keep me",
  },
  {
    id: "a2",
    sport: "trail",
    start: "2026-02-01T08:00:00Z",
    date: "2026-02-01",
    title: "On cursor",
  },
  {
    id: "a3",
    sport: "cycling",
    start: "2026-03-01T08:00:00Z",
    date: "2026-03-01",
    title: "After",
  },
];

describe("Present Cursor regen rules (#8)", () => {
  it("keeps strictly before and regenerates from cursor inclusive", () => {
    assert.equal(activityRegenDecision("2026-01-31", "2026-02-01"), "keep");
    assert.equal(activityRegenDecision("2026-02-01", "2026-02-01"), "regenerate");
    assert.equal(REGEN_RULES.coachInvocation, "external");
    assert.equal(REGEN_RULES.mode, "batch-regenerate");
  });

  it("partitions timeline activities", () => {
    const { keep, regenerate } = partitionTimelineByPresentCursor(
      metas,
      "2026-02-01",
    );
    assert.deepEqual(
      keep.map((a) => a.id),
      ["a1"],
    );
    assert.deepEqual(
      regenerate.map((a) => a.id),
      ["a2", "a3"],
    );
  });

  it("partitions life events by endDate before cursor", () => {
    const events: LifeEvent[] = [
      {
        id: "old",
        type: "vacation",
        startDate: "2026-01-01",
        endDate: "2026-01-10",
        title: "Past",
        origin: "automatic",
      },
      {
        id: "overlap",
        type: "injury",
        startDate: "2026-01-20",
        endDate: "2026-02-05",
        title: "Overlap",
        origin: "automatic",
      },
    ];
    const { keep, regenerate } = partitionLifeEventsByPresentCursor(
      events,
      "2026-02-01",
    );
    assert.deepEqual(
      keep.map((e) => e.id),
      ["old"],
    );
    assert.deepEqual(
      regenerate.map((e) => e.id),
      ["overlap"],
    );
  });

  it("builds regen plan stub without LLM", () => {
    const plan = buildRegenPlanStub({
      presentCursorDate: "2026-02-01",
      goalChanged: true,
      activities: metas,
    });
    assert.equal(plan.preserveActivityArchive, true);
    assert.equal(plan.coachInvocation, "external");
    assert.deepEqual(plan.keepActivityIds, ["a1"]);
    assert.deepEqual(plan.deleteOrReplaceActivityIds, ["a2", "a3"]);
    assert.ok(plan.notes.some((n) => n.includes("Goal changed")));
  });
});
