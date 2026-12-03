# `@thomas-drd/scrape-chrome`

Playwright scraper that **attaches to your already-running Chrome** via CDP (`connectOverCDP`). Strava / Google Sign-In stay in Augustin’s real Chrome profile — no headless Chromium OAuth, no Chrome extension.

Writes Shared State `reference/` for the Local Viewer (plus optional raw dumps / routes).

## Output layout

```
athletes/<athlete-id>/reference/
  profile-meta.json
  RAW-LAYOUT.md
  activity-archive/
    activities.json          # bare array — Viewer / Coach
    summary.json
    raw/<strava-id>.json     # per-activity page dump
    routes/<strava-id>.json  # polyline / map / streams when present
```

Only `reference/` is written. Identity / timeline / coach / goals are never touched.

## Mac: launch Chrome with remote debugging

**Quit Chrome completely** first (Cmd-Q). Chrome only allows one process per profile; attaching CDP to the locked Default profile fails.

Use a **dedicated profile directory** (recommended). Sign into Strava once in that window; Google Sign-In cookies stay there.

```bash
/Applications/Google\ Chrome.app/Contents/MacOS/Google\ Chrome \
  --remote-debugging-port=9222 \
  --user-data-dir="$HOME/chrome-debug-thomas-drd"
```

Optional: open the athlete tab yourself:

`https://www.strava.com/athletes/63462279` (Emma Hareng — Reference for Thomas DRD).

Confirm CDP is up: open `http://127.0.0.1:9222/json/version` in another browser tab — you should see a JSON blob with `webSocketDebuggerUrl`.

### Avoid locking Default

Do **not** pass `--user-data-dir` to your everyday Default profile while that Chrome is already open. Prefer `$HOME/chrome-debug-thomas-drd` (or any empty/new dir). If you already signed into Strava in Default and want to reuse it, quit Chrome, then launch **only** with:

```bash
/Applications/Google\ Chrome.app/Contents/MacOS/Google\ Chrome \
  --remote-debugging-port=9222
```

…but keep all normal browsing out of that session until you quit, or you will fight profile locks.

## Run the scraper

From the monorepo root (typical Mac path: `/Users/augustin/workspace/thomas-drd`):

```bash
pnpm install

# Builds @thomas-drd/scrape + scrape-chrome, then runs the CLI
# Defaults: Emma Hareng URL → packages/shared-state/athletes/thomas-drd/reference/
pnpm --filter @thomas-drd/scrape-chrome scrape:thomas-drd
```

Equivalent explicit command:

```bash
pnpm --filter @thomas-drd/scrape-chrome exec thomas-scrape-chrome \
  --url https://www.strava.com/athletes/63462279 \
  --workspace packages/shared-state \
  --athlete-id thomas-drd \
  --cdp http://127.0.0.1:9222
```

Useful flags:

| Flag | Meaning |
|------|---------|
| `--max-activities N` | Cap (default / hard max **2000**) |
| `--skip-activity-pages` | Faster: profile + week intervals only (no routes) |
| `--workspace <path>` | Shared State root (default: monorepo `packages/shared-state`, even when cwd is `apps/scrape-chrome`) |
| `--cdp URL` | Override CDP endpoint (`CHROME_CDP_URL` env also works) |

**Output path:** always `packages/shared-state/athletes/<id>/reference/` at the monorepo root (even when `pnpm --filter` sets cwd to `apps/scrape-chrome`). If you previously saw a nested `apps/scrape-chrome/packages/shared-state/…`, delete that nested tree after upgrading — it was a cwd bug.

**Routes / raw counts:** each activity page visit keys dumps by the URL activity id (not the first related activity on the page). `profile-meta.json` fields `pagination.activityPageVisits`, `rawDumpsCount`, and `routesWrittenCount` must match files under `raw/` and `routes/` after a successful run.

### Live progress (stderr)

While a scrape runs, stderr prints timestamped step lines (no huge HTML/JSON):

```
17:42:01 [cdp] connecting to http://127.0.0.1:9222…
17:42:01 [session] athleteId=63462279 loggedIn=true …
17:42:02 [feed] week 202648: +3 new (3 in response, 12 unique so far)
17:42:10 [activity] 1/50 id=123 GET https://www.strava.com/activities/123
17:42:11 [route] 1/50 id=123 written (polyline+map)
17:42:11 [activity] 1/50 id=123 ok sport=running date=2026-11-28 route=written (polyline+map)
17:45:00 [done] summary activitiesListed=50 pagesVisited=50 rawDumps=50 routesWritten=48 output=…/packages/shared-state/athletes/thomas-drd/reference
```

Steps: `cdp` · `session` · `feed` · `activity` · `route` · `write` · `done` · `warn` · `error`.

Then open the Local Viewer with `?athlete=thomas-drd`.

## How it scrapes

1. `chromium.connectOverCDP` → reuse Chrome cookies / Strava session.
2. Open athlete URL; parse `data-react-props` (`MediaThumbnailList`, feed `Microfrontend` `preFetchedEntries`).
3. Paginate weeks via same-origin XHR `#interval?interval=YYYYWW&…` → `/athletes/<id>/interval?…`.
4. For each activity id (unless `--skip-activity-pages`): visit activity page; extract fields + map polyline / streams JSON when present.
5. Write Viewer-compatible archive + raw dumps under `reference/`.

Hooks doc (Project store): `internal/strava-athlete-html-hooks.md`.

## Tests

```bash
pnpm --filter @thomas-drd/scrape-chrome test
```

Unit tests cover react-props / week-interval parsing (no live Chrome required). Live CDP scrape must be run on Mac with Chrome as above.

## Not in scope

- Chrome MV3 extension (`apps/scrape-extension` removed)
- Automating Google OAuth in a fresh Playwright Chromium
- Committing secrets / session tokens
