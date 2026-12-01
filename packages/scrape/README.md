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

## CLI

```bash
# MVP unlock — fixture seed
pnpm --filter @thomas-drd/scrape scrape:example

# Private / friends-only — reuse everyday Chrome Strava session via CDP
pnpm --filter @thomas-drd/scrape run cli -- --login --use-default-profile
# ONE ACTION: Quit Google Chrome completely (Cmd+Q). We relaunch your
# normal profile with --remote-debugging-port (no wipe; no password in chat).

pnpm --filter @thomas-drd/scrape run cli -- \
  --url https://www.strava.com/athletes/<id> \
  --workspace ../shared-state \
  --athlete-id <id> \
  --use-default-profile
```

## Local session (system Chrome CDP)

Playwright Chromium is **not** used for Google/Strava login (OAuth blocks automation browsers). Prefer:

```bash
thomas-scrape --login --use-default-profile
```

That waits for you to **Quit Chrome (Cmd+Q)**, then relaunches `/Applications/Google Chrome.app` with your everyday user-data-dir and `--remote-debugging-port=9222` so an existing Strava session is reused. We never delete that profile.

| Knob | Purpose |
|------|---------|
| `--login` | Capture Strava session via CDP; save `storageState` off-repo |
| `--use-default-profile` | Everyday Chrome user-data-dir (quit Chrome first) |
| `--chrome-profile <path>` | Override user-data-dir (default dedicated under `~/.config/thomas-drd/chrome-profile`) |
| `--cdp-url <url>` | Override DevTools endpoint (default `http://127.0.0.1:9222`) |
| `--storage-state <path>` | Override storageState JSON path |
| `THOMAS_SCRAPE_CHROME_PROFILE` | Env override for profile dir (path only) |
| `THOMAS_SCRAPE_CDP_URL` | Env override for CDP URL |
| `THOMAS_SCRAPE_STORAGE_STATE` | Env override for storageState path (path only — never raw cookies) |

Default storageState: `~/.config/thomas-drd/strava-storage-state.json`  
Do **not** commit profile dirs or storageState files.

## Strava public-page limits

Without a session, live mode still extracts public `__NEXT_DATA__` athlete meta and any `--activity-url` pages that remain readable. Use `--fixture` for a full MVP seed when you do not have a live session.

## Wiring into the monorepo

| Path | Package | Role |
|------|---------|------|
| `packages/scrape` | `@thomas-drd/scrape` | Playwright / CDP Reference Profile → Activity Archive |
