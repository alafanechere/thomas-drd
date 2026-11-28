import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { Decoder, Stream } from "@garmin/fitsdk";
import {
  generateActivityBytes,
  isMvpSport,
  writeActivityArtifacts,
  type MvpSport,
} from "../src/index.js"; // compiled via tsconfig.test.json → dist-test/

const SPORTS: MvpSport[] = ["trail", "running", "hiking", "cycling"];

function decodeFit(bytes: Uint8Array) {
  const stream = Stream.fromByteArray(Array.from(bytes));
  assert.equal(Decoder.isFIT(stream), true);
  const decoder = new Decoder(stream);
  assert.equal(decoder.isFIT(), true);
  assert.equal(decoder.checkIntegrity(), true);
  const { messages, errors } = decoder.read({
    convertTypesToStrings: true,
    convertDateTimesToDates: true,
  });
  assert.equal(errors.length, 0, `decode errors: ${JSON.stringify(errors)}`);
  return messages as {
    fileIdMesgs?: unknown[];
    recordMesgs?: { positionLat?: number; heartRate?: number }[];
    sessionMesgs?: { sport?: string; subSport?: string; totalDistance?: number }[];
    lapMesgs?: unknown[];
    activityMesgs?: unknown[];
  };
}

test("isMvpSport accepts only MVP sports", () => {
  assert.equal(isMvpSport("trail"), true);
  assert.equal(isMvpSport("swim"), false);
});

for (const sport of SPORTS) {
  test(`encodes valid FIT for ${sport}`, () => {
    const { fit, meta } = generateActivityBytes({
      activityId: `test-${sport}`,
      sport,
      title: `Test ${sport}`,
      startTime: "2026-06-15T08:00:00.000Z",
      seed: 42,
      route: {
        distanceM: sport === "cycling" ? 5_000 : 2_000,
        durationSec: 120,
        elevationGainM: 50,
        startLat: 45.92,
        startLon: 6.87,
        sampleIntervalSec: 2,
      },
    });

    assert.ok(fit.byteLength > 100);
    assert.equal(meta.sport, sport);
    assert.equal(meta.fitFile, "activity.fit");
    assert.equal(meta.durationSec, 120);
    assert.ok(meta.distanceM > 0);
    assert.ok(meta.avgHeartRateBpm !== null);

    const messages = decodeFit(fit);
    assert.ok((messages.fileIdMesgs?.length ?? 0) >= 1);
    assert.ok((messages.recordMesgs?.length ?? 0) >= 2);
    assert.ok((messages.lapMesgs?.length ?? 0) >= 1);
    assert.ok((messages.sessionMesgs?.length ?? 0) >= 1);
    assert.ok((messages.activityMesgs?.length ?? 0) === 1);

    const session = messages.sessionMesgs![0]!;
    if (sport === "trail") {
      assert.equal(session.sport, "running");
      assert.equal(session.subSport, "trail");
    } else if (sport === "running") {
      assert.equal(session.sport, "running");
    } else if (sport === "hiking") {
      assert.equal(session.sport, "hiking");
    } else {
      assert.equal(session.sport, "cycling");
    }

    const withGps = messages.recordMesgs!.filter((r) => r.positionLat !== undefined);
    assert.ok(withGps.length >= 2, "expected GPS positions in records");
    const withHr = messages.recordMesgs!.filter((r) => r.heartRate !== undefined);
    assert.ok(withHr.length >= 2, "expected heart-rate in records");
  });
}

test("writeActivityArtifacts writes activity.fit + meta.json", async () => {
  const dir = await mkdtemp(path.join(tmpdir(), "thomas-fit-"));
  try {
    const result = await writeActivityArtifacts(
      {
        activityId: "2026-06-15-morning-run",
        sport: "running",
        title: "Morning run",
        startTime: "2026-06-15T07:30:00.000Z",
        lifeEvent: null,
        photoRefs: ["photos/a.jpg"],
        seed: 7,
        route: {
          distanceM: 1_000,
          durationSec: 60,
          sampleIntervalSec: 5,
          startLat: 48.85,
          startLon: 2.35,
        },
      },
      dir,
    );

    assert.equal(path.basename(result.activityDir), "2026-06-15-morning-run");
    const fit = await readFile(result.fitPath);
    const metaRaw = await readFile(result.metaPath, "utf8");
    const meta = JSON.parse(metaRaw) as { fitFile: string; photoRefs: string[] };
    assert.equal(meta.fitFile, "activity.fit");
    assert.deepEqual(meta.photoRefs, ["photos/a.jpg"]);
    decodeFit(fit);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("accepts explicit track points", () => {
  const start = Date.parse("2026-01-01T10:00:00.000Z");
  const { fit, meta } = generateActivityBytes({
    activityId: "explicit-track",
    sport: "hiking",
    title: "Ridge walk",
    startTime: start,
    route: {
      points: [
        { lat: 45.9, lon: 6.8, elevationM: 1000, heartRateBpm: 110 },
        { lat: 45.901, lon: 6.801, elevationM: 1020, heartRateBpm: 120 },
        { lat: 45.902, lon: 6.802, elevationM: 1050, heartRateBpm: 125 },
      ],
      sampleIntervalSec: 30,
    },
  });
  assert.equal(meta.durationSec, 60);
  assert.ok(meta.elevationGainM >= 40);
  decodeFit(fit);
});
