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

# Private / friends-only profile — system Google Chrome over CDP
pnpm --filter @thomas-drd/scrape run login
# ONE ACTION: in the Google Chrome window that opens (dedicated debug
# profile under ~/.config/thomas-drd/chrome-profile — not your main Chrome),
# log into Strava. Google sign-in works there. Do not paste passwords into chat.

pnpm --filter @thomas-drd/scrape run cli -- \
  --url https://www.strava.com/athletes/<id> \
  --workspace ../shared-state \
  --athlete-id <id>
```

## Local session (system Chrome CDP)

Playwright Chromium is **not** used for login — Google OAuth blocks automation browsers. `--login` launches real `/Applications/Google Chrome.app` with:

- `--remote-debugging-port=9222`
- `--user-data-dir=~/.config/thomas-drd/chrome-profile` (dedicated; **never** your main Chrome profile)

| Knob | Purpose |
|------|---------|
| `--login` | Launch system Chrome + wait for Strava login; save `storageState` off-repo |
| `--chrome-profile <path>` | Override dedicated user-data-dir |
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
