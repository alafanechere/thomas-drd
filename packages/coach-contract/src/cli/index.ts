#!/usr/bin/env node
import { mkdir, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { resolveAthletePaths } from "../paths.js";
import { loadCoachReadableState } from "../io/read.js";
import { buildRegenPlanStub } from "../regen/rules.js";
import {
  generateLifeEvents,
  writeLifeEventsFile,
} from "../life-events/generate.js";
import { partitionLifeEventsByPresentCursor } from "../regen/rules.js";
import { IsoDateSchema } from "../schemas/present-cursor.js";

function usage(): never {
  console.error(`Usage:
  coach-contract regen --root <shared-state> --athlete <id> [--goal-changed] [--out <file>]
  coach-contract life-events --root <shared-state> --athlete <id> --from <YYYY-MM-DD> --to <YYYY-MM-DD> [--seed <n>] [--locale fr|en] [--dry-run]

Library/CLI stubs for Fake Athlete Coach contract (#7–#9). No in-app LLM.`);
  process.exit(1);
  throw new Error("unreachable");
}

function flag(args: string[], name: string): string | undefined {
  const idx = args.indexOf(name);
  if (idx === -1) return undefined;
  return args[idx + 1];
}

function has(args: string[], name: string): boolean {
  return args.includes(name);
}

async function cmdRegen(args: string[]): Promise<void> {
  const root = flag(args, "--root");
  const athlete = flag(args, "--athlete");
  if (!root || !athlete) usage();

  const paths = resolveAthletePaths(resolve(root), athlete);
  const state = await loadCoachReadableState(paths);
  const plan = buildRegenPlanStub({
    presentCursorDate: state.presentCursor.date,
    goalChanged: has(args, "--goal-changed"),
    activities: state.timelineActivities,
    lifeEvents: state.lifeEvents?.events,
  });

  const out = flag(args, "--out");
  const payload = `${JSON.stringify(plan, null, 2)}\n`;
  if (out) {
    await mkdir(dirname(resolve(out)), { recursive: true });
    await writeFile(resolve(out), payload, "utf8");
    console.log(`Wrote regen plan stub → ${resolve(out)}`);
  } else {
    process.stdout.write(payload);
  }

  console.error(
    "Note: invoke external Coach Agent to rewrite plan/timeline; this CLI does not call an LLM.",
  );
}

async function cmdLifeEvents(args: string[]): Promise<void> {
  const root = flag(args, "--root");
  const athlete = flag(args, "--athlete");
  const from = flag(args, "--from");
  const to = flag(args, "--to");
  if (!root || !athlete || !from || !to) usage();

  IsoDateSchema.parse(from);
  IsoDateSchema.parse(to);

  const seed = Number(flag(args, "--seed") ?? "1");
  const locale = (flag(args, "--locale") as "en" | "fr" | undefined) ?? "en";
  const dryRun = has(args, "--dry-run");

  const paths = resolveAthletePaths(resolve(root), athlete);
  let retain = undefined as
    | import("../schemas/life-events.js").LifeEvent[]
    | undefined;

  try {
    const state = await loadCoachReadableState(paths);
    const partitioned = partitionLifeEventsByPresentCursor(
      state.lifeEvents?.events ?? [],
      state.presentCursor.date,
    );
    retain = partitioned.keep;
  } catch {
    // Athlete may not have present-cursor yet during bootstrap.
  }

  const generated = generateLifeEvents({
    windowStart: from,
    windowEnd: to,
    seed,
    locale,
  });

  if (dryRun) {
    process.stdout.write(
      `${JSON.stringify({ version: 1, events: generated, retain }, null, 2)}\n`,
    );
    return;
  }

  const written = await writeLifeEventsFile(paths.lifeEvents, generated, {
    retain,
  });
  console.log(
    `Wrote ${written.events.length} life events → ${paths.lifeEvents}`,
  );
}

async function main(): Promise<void> {
  const [, , command, ...args] = process.argv;
  if (command === "regen") {
    await cmdRegen(args);
    return;
  }
  if (command === "life-events") {
    await cmdLifeEvents(args);
    return;
  }
  usage();
}

main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
