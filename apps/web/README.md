# `@thomas-drd/web` — Local Viewer

Private Next.js Local Viewer for Fake Athlete Shared State (spec §11–§12). Reads athlete data from the filesystem only — no Strava/Garmin upload, no in-app LLM.

## Screens

| Route | Screen |
|-------|--------|
| `/` | Feed (archive + Synthetic Timeline, MVP sport filters) |
| `/activities/[id]` | Detail (FIT download + map/stats placeholders, photos, metadata) |
| `/profile` | Athlete Identity + derived archive stats |
| `/goals` | Goal, editable Present Cursor, Coach plan, Life Events |

UI strings are bilingual **EN / FR** (cookie + switcher).

## Run (sample data)

From the monorepo root:

```bash
pnpm install
pnpm --filter @thomas-drd/shared-state build
pnpm dev
```

Open [http://localhost:3000](http://localhost:3000). By default the app loads:

`apps/web/sample-shared-state` → athlete `thomas`

## Point at a real Shared State repo

```bash
SHARED_STATE_PATH=/absolute/path/to/shared-state-repo pnpm dev
```

The path must contain `athletes/<id>/…` per `@thomas-drd/shared-state`.

## Scripts

```bash
pnpm --filter @thomas-drd/web dev
pnpm --filter @thomas-drd/web build
pnpm --filter @thomas-drd/web typecheck
```
