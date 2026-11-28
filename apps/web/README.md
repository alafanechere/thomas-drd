# `@thomas-drd/web` — Local Viewer

Private Next.js Local Viewer for Fake Athlete Shared State (spec §11–§12). Reads athlete data from the filesystem only — no Strava/Garmin upload, no in-app LLM.

## Screens

| Route | Screen |
|-------|--------|
| `/` | Feed (archive + Synthetic Timeline, MVP sport filters) |
| `/activities/[id]` | Detail (FIT download when present + map/stats placeholders, photos, metadata) |
| `/profile` | Athlete Identity + derived archive stats |
| `/goals` | Goal, editable Present Cursor, Coach plan, Life Events |

UI strings are bilingual **EN / FR** (cookie + switcher).

## First test (scrape fixture on main)

From the monorepo root:

```bash
pnpm install
pnpm --filter @thomas-drd/shared-state build
pnpm dev
```

Open **http://localhost:3000**

Default Shared State root (when `SHARED_STATE_PATH` is unset):

`packages/shared-state` → athlete **`_example`** (Activity Archive fixture from scrape #15)

Click through:

1. **Feed** (`/`) — archive activities (running / trail / hiking / cycling filters)
2. Open any activity → **Detail** (map/stats placeholders; FIT download if `activity.fit` exists; photos if present)
3. **Profile** — Example Athlete identity + archive stats
4. **Goals / Plan** — goal markdown, Present Cursor (editable), coach plan, Life Events
5. Switch **English / Français** in the top bar

### Explicit Shared State path

```bash
SHARED_STATE_PATH="$(pwd)/packages/shared-state" pnpm dev
```

Optional richer demo (timeline + FIT stubs):

```bash
SHARED_STATE_PATH="$(pwd)/apps/web/sample-shared-state" pnpm dev
```

## Scripts

```bash
pnpm --filter @thomas-drd/web dev
pnpm --filter @thomas-drd/web build
pnpm --filter @thomas-drd/web typecheck
```
