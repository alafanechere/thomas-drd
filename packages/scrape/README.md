# `@thomas-drd/scrape`

Playwright CLI that scrapes a Strava **Reference Profile** and writes the Shared State `reference/` Activity Archive (spec §5).

Writes **only**:

```
athletes/<id>/reference/profile-meta.json
athletes/<id>/reference/activity-archive/activities.json   # bare array
athletes/<id>/reference/activity-archive/summary.json
```

Never touches `identity.json`, timeline, coach, or goals (idempotent re-scrape of `reference/` only). Scraped display names stay in `profile-meta.json` as reference metadata — they are **not** Athlete Identity.

## Setup

Already on the monorepo workspace via `packages/*` in `pnpm-workspace.yaml`. From the repo root:

```bash
pnpm install
pnpm --filter @thomas-drd/scrape exec playwright install chromium
pnpm --filter @thomas-drd/scrape build
pnpm --filter @thomas-drd/scrape test
```

If this package is used **standalone** (outside the monorepo), `cd packages/scrape && npm install && npx playwright install chromium && npm run build`.

## CLI

```bash
# Recommended MVP unlock — fixture seed into the sample athlete
pnpm --filter @thomas-drd/scrape scrape:example
# equivalent:
pnpm --filter @thomas-drd/scrape exec thomas-scrape --fixture \
  --athlete-dir ../shared-state/athletes/_example

# One-time Strava login (headed Chrome) — cookies saved OFF-REPO
pnpm --filter @thomas-drd/scrape exec thomas-scrape --login
# Log into Strava in the window that opens, then press Enter in the terminal.
# Never paste passwords into chat or put cookie values on argv.

# Live scrape (reuses saved storageState when present)
pnpm --filter @thomas-drd/scrape exec thomas-scrape \
  --url https://www.strava.com/athletes/<id> \
  --workspace ../shared-state \
  --athlete-id _example

# Merge specific activity pages
thomas-scrape --url https://www.strava.com/athletes/<id> \
  --athlete-dir /path/to/athletes/my-athlete \
  --activity-url https://www.strava.com/activities/<id>
```

## Local session (private profiles)

Anonymous scrapes often hit a Strava login wall. For friends-only / private Reference Profiles:

| Knob | Purpose |
|------|---------|
| `--login` | Opens headed Chrome; you log in once in that window; saves Playwright `storageState` |
| `--storage-state <path>` | Override path to the JSON file |
| `THOMAS_SCRAPE_STORAGE_STATE` | Same override via env (**path only** — never put raw cookie strings here) |

Default path (gitignored / outside the repo): `~/.config/thomas-drd/strava-storage-state.json`  
(or `$XDG_CONFIG_HOME/thomas-drd/strava-storage-state.json`).

Do **not** commit storageState files. The package `.gitignore` already blocks `*storage-state*.json`.

## Strava public-page limits

Without a session, live mode still extracts public `__NEXT_DATA__` athlete meta (id, name, country) and any `--activity-url` pages that remain readable. Distance / duration / elevation are often omitted on anonymous activity cards.

Use `--fixture` for a full statistical/geographic seed so the Local Viewer can unlock (ADR 0004) and the Coach Agent can read an archive when you do not have a live session.

## Wiring into the monorepo

No root `package.json` change is required when `pnpm-workspace.yaml` already includes `packages/*` (current repo). Optional root README table entry:

| Path | Package | Role |
|------|---------|------|
| `packages/scrape` | `@thomas-drd/scrape` | Playwright Reference Profile → Activity Archive |

Optional root script:

```json
"scrape:example": "pnpm --filter @thomas-drd/scrape scrape:example"
```
