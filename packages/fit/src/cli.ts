#!/usr/bin/env node
import { readFile } from "node:fs/promises";
import { isMvpSport } from "./sports.js";
import type { ActivityInput, MvpSport } from "./types.js";
import { writeActivityArtifacts } from "./write.js";

function usage(): never {
  console.error(`Usage:
  thomas-fit --out <dir> --sport <trail|running|hiking|cycling> --id <activity-id> --title <title> --start <ISO-8601> [options]
  thomas-fit --from-json <spec.json> --out <dir>

Options:
  --distance-m <n>         Synthetic route distance (meters)
  --duration-sec <n>       Synthetic duration (seconds)
  --elevation-gain-m <n>   Synthetic climb (meters)
  --start-lat <n>          Route start latitude
  --start-lon <n>          Route start longitude
  --interval-sec <n>       Sample interval (default 1)
  --life-event <text>      Optional life-event for meta.json
  --photo-ref <path>       Photo ref (repeatable)
  --seed <n>               Deterministic synth seed

Writes <out>/<activity-id>/activity.fit and meta.json`);
  process.exit(1);
}

function flagValue(argv: string[], name: string): string | undefined {
  const i = argv.indexOf(name);
  if (i === -1) return undefined;
  const v = argv[i + 1];
  if (v === undefined || v.startsWith("--")) {
    throw new Error(`Missing value for ${name}`);
  }
  return v;
}

function flagAll(argv: string[], name: string): string[] {
  const out: string[] = [];
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === name) {
      const v = argv[i + 1];
      if (v === undefined || v.startsWith("--")) {
        throw new Error(`Missing value for ${name}`);
      }
      out.push(v);
      i++;
    }
  }
  return out;
}

function numFlag(argv: string[], name: string): number | undefined {
  const v = flagValue(argv, name);
  if (v === undefined) return undefined;
  const n = Number(v);
  if (!Number.isFinite(n)) throw new Error(`Invalid number for ${name}: ${v}`);
  return n;
}

async function inputFromFlags(argv: string[]): Promise<{ input: ActivityInput; outDir: string }> {
  const outDir = flagValue(argv, "--out");
  const sportRaw = flagValue(argv, "--sport");
  const activityId = flagValue(argv, "--id");
  const title = flagValue(argv, "--title");
  const startTime = flagValue(argv, "--start");

  if (!outDir || !sportRaw || !activityId || !title || !startTime) {
    usage();
  }
  if (!isMvpSport(sportRaw)) {
    throw new Error(`Unsupported sport "${sportRaw}" (MVP: trail|running|hiking|cycling)`);
  }

  const sport: MvpSport = sportRaw;
  const input: ActivityInput = {
    activityId,
    sport,
    title,
    startTime,
    lifeEvent: flagValue(argv, "--life-event") ?? null,
    photoRefs: flagAll(argv, "--photo-ref"),
    seed: numFlag(argv, "--seed"),
    route: {
      distanceM: numFlag(argv, "--distance-m"),
      durationSec: numFlag(argv, "--duration-sec"),
      elevationGainM: numFlag(argv, "--elevation-gain-m"),
      startLat: numFlag(argv, "--start-lat"),
      startLon: numFlag(argv, "--start-lon"),
      sampleIntervalSec: numFlag(argv, "--interval-sec"),
    },
  };

  return { input, outDir };
}

async function inputFromJson(argv: string[]): Promise<{ input: ActivityInput; outDir: string }> {
  const jsonPath = flagValue(argv, "--from-json");
  const outDir = flagValue(argv, "--out");
  if (!jsonPath || !outDir) usage();

  const raw = JSON.parse(await readFile(jsonPath, "utf8")) as ActivityInput;
  if (!raw.activityId || !raw.sport || !raw.title || !raw.startTime || !raw.route) {
    throw new Error("JSON must include activityId, sport, title, startTime, route");
  }
  if (!isMvpSport(raw.sport)) {
    throw new Error(`Unsupported sport "${raw.sport}"`);
  }
  return { input: raw, outDir };
}

async function main(): Promise<void> {
  const argv = process.argv.slice(2);
  if (argv.length === 0 || argv.includes("--help") || argv.includes("-h")) {
    usage();
  }

  try {
    const { input, outDir } = argv.includes("--from-json")
      ? await inputFromJson(argv)
      : await inputFromFlags(argv);

    const result = await writeActivityArtifacts(input, outDir);
    console.log(
      JSON.stringify(
        {
          ok: true,
          activityDir: result.activityDir,
          fitPath: result.fitPath,
          metaPath: result.metaPath,
          meta: result.meta,
        },
        null,
        2,
      ),
    );
  } catch (err) {
    console.error(err instanceof Error ? err.message : err);
    process.exit(1);
  }
}

void main();
