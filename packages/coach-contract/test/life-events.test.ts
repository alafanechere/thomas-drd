import assert from "node:assert/strict";
import { mkdtemp, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";
import {
  generateLifeEvents,
  toLifeEventsFile,
  writeLifeEventsFile,
} from "../src/life-events/generate.js";
import { LIFE_EVENT_TYPE_RULES } from "../src/life-events/rules.js";
import { LifeEventsFileSchema } from "../src/schemas/life-events.js";

describe("Life Events auto generation (#9)", () => {
  it("exposes weighted type rules", () => {
    assert.ok(LIFE_EVENT_TYPE_RULES.length >= 3);
    const types = new Set(LIFE_EVENT_TYPE_RULES.map((r) => r.type));
    assert.ok(types.has("injury"));
    assert.ok(types.has("illness"));
    assert.ok(types.has("vacation"));
  });

  it("generates deterministic events for a seed", () => {
    const a = generateLifeEvents({
      windowStart: "2026-01-01",
      windowEnd: "2026-12-31",
      seed: 42,
      locale: "en",
    });
    const b = generateLifeEvents({
      windowStart: "2026-01-01",
      windowEnd: "2026-12-31",
      seed: 42,
      locale: "en",
    });
    assert.deepEqual(a, b);
    assert.ok(a.length >= 1);
    for (const event of a) {
      assert.equal(event.origin, "automatic");
      assert.ok(event.endDate >= event.startDate);
      assert.ok(event.startDate >= "2026-01-01");
      assert.ok(event.endDate <= "2026-12-31");
    }
    // No overlaps
    for (let i = 0; i < a.length; i++) {
      for (let j = i + 1; j < a.length; j++) {
        const x = a[i]!;
        const y = a[j]!;
        const overlap = x.startDate <= y.endDate && y.startDate <= x.endDate;
        assert.equal(overlap, false);
      }
    }
  });

  it("writes life-events.json and validates schema", async () => {
    const dir = await mkdtemp(join(tmpdir(), "coach-contract-le-"));
    const filePath = join(dir, "timeline", "life-events.json");
    const events = generateLifeEvents({
      windowStart: "2026-06-01",
      windowEnd: "2026-09-30",
      seed: 7,
      locale: "fr",
    });
    const written = await writeLifeEventsFile(filePath, events, {
      retain: [
        {
          id: "keep-me",
          type: "vacation",
          startDate: "2026-01-01",
          endDate: "2026-01-07",
          title: "Old vacation",
          origin: "automatic",
        },
      ],
    });
    assert.ok(written.events.some((e) => e.id === "keep-me"));
    const raw = JSON.parse(await readFile(filePath, "utf8"));
    const parsed = LifeEventsFileSchema.parse(raw);
    assert.equal(parsed.version, 1);
    assert.deepEqual(toLifeEventsFile(parsed.events).events, parsed.events);
  });
});
