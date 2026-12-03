import assert from "node:assert/strict";
import test from "node:test";
import {
  createProgressLogger,
  formatProgressLine,
  formatProgressTime,
} from "../dist/index.js";

test("formatProgressTime pads HH:MM:SS", () => {
  const d = new Date(2026, 11, 3, 9, 5, 7);
  assert.equal(formatProgressTime(d), "09:05:07");
});

test("formatProgressLine includes time, step, and message", () => {
  const d = new Date(2026, 11, 3, 17, 42, 1);
  assert.equal(
    formatProgressLine("feed", "week 202648: +3 new", d),
    "17:42:01 [feed] week 202648: +3 new",
  );
});

test("createProgressLogger writes once and forwards onProgress", () => {
  const written = [];
  const forwarded = [];
  const log = createProgressLogger({
    write: (line) => written.push(line),
    onProgress: (line) => forwarded.push(line),
    now: () => new Date(2026, 11, 3, 12, 0, 0),
  });
  log("activity", "1/2 id=42 ok");
  assert.deepEqual(written, ["12:00:00 [activity] 1/2 id=42 ok"]);
  assert.deepEqual(forwarded, written);
});
