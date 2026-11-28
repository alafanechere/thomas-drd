import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { encodeActivityFit } from "./encode.js";
import { resolveTrack } from "./track.js";
import type { ActivityInput, ActivityMeta, WriteResult } from "./types.js";

export function buildMeta(input: ActivityInput, track: ReturnType<typeof resolveTrack>): ActivityMeta {
  const pts = track.points;
  let sumHr = 0;
  let sumCadence = 0;
  let sumPower = 0;
  let nCadence = 0;
  let nPower = 0;
  let minLat = Infinity;
  let maxLat = -Infinity;
  let minLon = Infinity;
  let maxLon = -Infinity;

  for (const p of pts) {
    sumHr += p.heartRateBpm;
    if (p.cadenceRpm !== undefined) {
      sumCadence += p.cadenceRpm;
      nCadence++;
    }
    if (p.powerW !== undefined) {
      sumPower += p.powerW;
      nPower++;
    }
    minLat = Math.min(minLat, p.lat);
    maxLat = Math.max(maxLat, p.lat);
    minLon = Math.min(minLon, p.lon);
    maxLon = Math.max(maxLon, p.lon);
  }

  return {
    activityId: input.activityId,
    sport: input.sport,
    title: input.title,
    startTime: track.startTime.toISOString(),
    endTime: track.endTime.toISOString(),
    durationSec: track.durationSec,
    distanceM: Math.round(track.distanceM * 10) / 10,
    elevationGainM: track.elevationGainM,
    avgHeartRateBpm: pts.length ? Math.round(sumHr / pts.length) : null,
    avgCadenceRpm: nCadence ? Math.round(sumCadence / nCadence) : null,
    avgPowerW: nPower ? Math.round(sumPower / nPower) : null,
    fitFile: "activity.fit",
    lifeEvent: input.lifeEvent ?? null,
    photoRefs: input.photoRefs ?? [],
    bounds: { minLat, maxLat, minLon, maxLon },
  };
}

/**
 * Write `activity.fit` + `meta.json` under `outDir/<activityId>/`
 * (Shared State layout: timeline/activities/<activity-id>/).
 */
export async function writeActivityArtifacts(
  input: ActivityInput,
  outDir: string,
): Promise<WriteResult> {
  if (!input.activityId.trim()) {
    throw new Error("activityId is required");
  }

  const track = resolveTrack(input);
  const fitBytes = encodeActivityFit(input.sport, track);
  const meta = buildMeta(input, track);

  const activityDir = path.resolve(outDir, input.activityId);
  await mkdir(activityDir, { recursive: true });

  const fitPath = path.join(activityDir, "activity.fit");
  const metaPath = path.join(activityDir, "meta.json");

  await writeFile(fitPath, fitBytes);
  await writeFile(metaPath, `${JSON.stringify(meta, null, 2)}\n`, "utf8");

  return { activityDir, fitPath, metaPath, meta };
}

/** Sync-friendly encode without disk I/O. */
export function generateActivityBytes(input: ActivityInput): {
  fit: Uint8Array;
  meta: ActivityMeta;
} {
  const track = resolveTrack(input);
  return {
    fit: encodeActivityFit(input.sport, track),
    meta: buildMeta(input, track),
  };
}
