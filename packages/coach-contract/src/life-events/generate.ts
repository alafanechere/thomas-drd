import { writeFile, mkdir } from "node:fs/promises";
import { dirname } from "node:path";
import {
  LifeEventsFileSchema,
  type LifeEvent,
  type LifeEventsFile,
} from "../schemas/life-events.js";
import { IsoDateSchema } from "../schemas/present-cursor.js";
import {
  createRng,
  DEFAULT_MIN_GAP_DAYS,
  expectedEventCount,
  LIFE_EVENT_TYPE_RULES,
  pickWeightedType,
  sampleDurationDays,
  type LifeEventGenerationConfig,
} from "./rules.js";

function parseUtcDate(iso: string): Date {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

function formatUtcDate(date: Date): string {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, "0");
  const d = String(date.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function addDays(iso: string, days: number): string {
  const dt = parseUtcDate(iso);
  dt.setUTCDate(dt.getUTCDate() + days);
  return formatUtcDate(dt);
}

function dayDiffInclusive(start: string, end: string): number {
  const ms =
    parseUtcDate(end).getTime() - parseUtcDate(start).getTime();
  return Math.floor(ms / 86_400_000) + 1;
}

function overlaps(
  aStart: string,
  aEnd: string,
  bStart: string,
  bEnd: string,
): boolean {
  return aStart <= bEnd && bStart <= aEnd;
}

/**
 * Generate automatic Life Events for a planning window.
 * Pure function — does not write disk (see `writeLifeEventsFile`).
 */
export function generateLifeEvents(
  config: LifeEventGenerationConfig,
): LifeEvent[] {
  IsoDateSchema.parse(config.windowStart);
  IsoDateSchema.parse(config.windowEnd);
  if (config.windowEnd < config.windowStart) {
    throw new Error("windowEnd must be >= windowStart");
  }

  const rng = createRng(config.seed);
  const locale = config.locale ?? "en";
  const minGap = config.minGapDays ?? DEFAULT_MIN_GAP_DAYS;
  const windowDays = dayDiffInclusive(config.windowStart, config.windowEnd);
  const expected = expectedEventCount(windowDays);
  const target = Math.max(
    0,
    Math.min(
      config.maxEvents ?? Math.ceil(expected + 1),
      Math.round(expected + (rng() - 0.5)),
    ),
  );

  const events: LifeEvent[] = [];
  let attempts = 0;
  const maxAttempts = Math.max(20, target * 12);

  while (events.length < target && attempts < maxAttempts) {
    attempts += 1;
    const rule = pickWeightedType(rng);
    const duration = sampleDurationDays(rng, rule);
    const latestStartOffset = Math.max(0, windowDays - duration);
    const startOffset = Math.floor(rng() * (latestStartOffset + 1));
    const startDate = addDays(config.windowStart, startOffset);
    const endDate = addDays(startDate, duration - 1);
    if (endDate > config.windowEnd) continue;

    const blocked = events.some((existing) => {
      if (overlaps(startDate, endDate, existing.startDate, existing.endDate)) {
        return true;
      }
      const gapBefore = dayDiffInclusive(existing.endDate, startDate) - 1;
      const gapAfter = dayDiffInclusive(endDate, existing.startDate) - 1;
      // If ranges are ordered, enforce min gap between them.
      if (existing.endDate < startDate && gapBefore < minGap) return true;
      if (endDate < existing.startDate && gapAfter < minGap) return true;
      return false;
    });
    if (blocked) continue;

    const id = `le-${config.seed}-${events.length + 1}-${rule.type}`;
    events.push({
      id,
      type: rule.type,
      startDate,
      endDate,
      title: rule.defaultTitle[locale],
      origin: "automatic",
      notes: `Auto-generated (${rule.type}); weight=${rule.weight}`,
    });
  }

  events.sort((a, b) =>
    a.startDate === b.startDate
      ? a.id.localeCompare(b.id)
      : a.startDate.localeCompare(b.startDate),
  );

  return events;
}

export function toLifeEventsFile(events: LifeEvent[]): LifeEventsFile {
  return LifeEventsFileSchema.parse({ version: 1, events });
}

/**
 * Write `timeline/life-events.json` (creates parent dirs).
 * Merges with `retain` events (typically those kept before Present Cursor).
 */
export async function writeLifeEventsFile(
  filePath: string,
  events: LifeEvent[],
  options?: { retain?: LifeEvent[] },
): Promise<LifeEventsFile> {
  const retained = options?.retain ?? [];
  const byId = new Map<string, LifeEvent>();
  for (const event of [...retained, ...events]) {
    byId.set(event.id, event);
  }
  const merged = toLifeEventsFile(
    [...byId.values()].sort((a, b) =>
      a.startDate === b.startDate
        ? a.id.localeCompare(b.id)
        : a.startDate.localeCompare(b.startDate),
    ),
  );
  await mkdir(dirname(filePath), { recursive: true });
  await writeFile(filePath, `${JSON.stringify(merged, null, 2)}\n`, "utf8");
  return merged;
}

/** Re-export rule table for Coach runbooks / docs generators. */
export { LIFE_EVENT_TYPE_RULES };
