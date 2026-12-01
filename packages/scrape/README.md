# `@thomas-drd/scrape`

Playwright CLI that scrapes a **public** Strava **Reference Profile** and writes the Shared State `reference/` Activity Archive (spec §5).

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

# Live public scrape (meta always; activity rows often empty when anonymous)
pnpm --filter @thomas-drd/scrape exec thomas-scrape \
  --url https://www.strava.com/athletes/<id> \
  --workspace ../shared-state \
  --athlete-id _example

# Merge specific public activity pages
thomas-scrape --url https://www.strava.com/athletes/<id> \
  --athlete-dir /path/to/athletes/my-athlete \
  --activity-url https://www.strava.com/activities/<id>
```

## Strava public-page limits

Anonymous browsers currently hit a login wall on athlete activity feeds. Live mode still extracts public `__NEXT_DATA__` athlete meta (id, name, country) and any `--activity-url` pages that remain readable. Distance / duration / elevation are often omitted on anonymous activity cards.

Use `--fixture` for a full statistical/geographic seed so the Local Viewer can unlock (ADR 0004) and the Coach Agent can read an archive.

For a **logged-in** Reference Profile (friends / private-visible activities), prefer the Chrome extension — it reuses your existing Strava session with no Playwright auth/CDP:

→ [apps/scrape-extension/README.md](../../apps/scrape-extension/README.md)

## Wiring into the monorepo

No root `package.json` change is required when `pnpm-workspace.yaml` already includes `packages/*` (current repo). Optional root README table entry:

| Path | Package | Role |
|------|---------|------|
| `packages/scrape` | `@thomas-drd/scrape` | Playwright Reference Profile → Activity Archive |

Optional root script:

```json
"scrape:example": "pnpm --filter @thomas-drd/scrape scrape:example"
```
