# `@thomas-drd/fit`

Standalone package that generates **FIT Artifacts** for Fake Athlete synthetic activities (ADR 0002).

Writes Shared State layout companions:

```
<out>/<activity-id>/
  activity.fit   # source of truth (GPS + sensors)
  meta.json      # light index — not a FIT substitute
```

MVP sports: `trail`, `running`, `hiking`, `cycling`.

This package is intentionally **standalone** (`cd packages/fit && npm install`) so it does not depend on a root workspace.

## Install

```bash
cd packages/fit
npm install
npm run build
```

## Library

```ts
import { writeActivityArtifacts, generateActivityBytes } from "@thomas-drd/fit";

await writeActivityArtifacts(
  {
    activityId: "2026-06-15-trail-long",
    sport: "trail",
    title: "Long trail",
    startTime: "2026-06-15T08:00:00.000Z",
    photoRefs: [],
    route: {
      distanceM: 20_000,
      durationSec: 2 * 60 * 60,
      elevationGainM: 900,
      startLat: 45.9237,
      startLon: 6.8694,
    },
  },
  "athletes/demo/timeline/activities",
);
```

`route.points` can supply an explicit GPS track; otherwise a deterministic synthetic route is generated (seeded by `activityId` or `seed`).

Records include position, altitude, speed, heart rate, and sport-appropriate cadence / power when feasible.

## CLI

```bash
npm run build
node dist/cli.js \
  --out ./tmp-activities \
  --sport running \
  --id 2026-06-15-morning-run \
  --title "Morning run" \
  --start 2026-06-15T07:30:00.000Z \
  --distance-m 10000 \
  --duration-sec 3000
```

Or `--from-json activity-spec.json --out ./tmp-activities`.

## Test

```bash
npm test
```

Round-trips generated files through `@garmin/fitsdk` `Decoder.checkIntegrity()`.
