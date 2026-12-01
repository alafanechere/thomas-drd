# Strava Reference scrape (Chrome extension)

MV3 extension that scrapes a Strava **Reference Profile** using **your logged-in Chrome session** (no Playwright auth, no CDP, no cookie export).

Writes the same Shared State layout as `@thomas-drd/scrape`:

```
athletes/<athlete-id>/reference/profile-meta.json
athletes/<athlete-id>/reference/activity-archive/activities.json
athletes/<athlete-id>/reference/activity-archive/summary.json
```

Only `reference/` is produced. Athlete Identity / timeline / coach are never touched.

The Playwright package under `packages/scrape` stays available for **fixture** seeds and anonymous public meta. Prefer this extension when the Reference Profile needs a real Strava login (friends / private-visible activities).

## Install (load unpacked) — Mac

1. Clone / pull `thomas-drd`, then open Chrome → `chrome://extensions`
2. Enable **Developer mode**
3. **Load unpacked** → select this folder:
   ```
   /Users/<you>/…/thomas-drd/apps/scrape-extension
   ```
4. After pulling extension fixes: on `chrome://extensions`, click **Reload** on “Thomas DRD — Strava Reference Scrape”, then hard-refresh the Strava athlete tab (`Cmd+R`) before scraping again.

## Scrape

1. Log into [strava.com](https://www.strava.com) in the same Chrome profile.
2. Open the Reference Profile, e.g. `https://www.strava.com/athletes/63462279`.
3. Click the extension action → confirm **Athlete id** (default `thomas-drd`).
4. **Scrape current tab** → save the downloaded zip (`thomas-drd-reference.zip`).

## Pagination (week intervals)

Strava’s athlete UI pages activities by **week** using a hash like:

```
https://www.strava.com/athletes/63462279#interval?interval=202601&interval_type=week&chart_type=miles&year_offset=0
```

The extension walks the same sequence **server-side** (logged-in cookies):

```
GET /athletes/<id>/interval?interval=YYYYWW&interval_type=week&chart_type=miles&year_offset=0
```

starting at the current ISO week and stepping **backward** (`202601` → `202553` → …) until an MVP cap is hit.

### MVP caps

| Cap | Default | Notes |
|-----|---------|--------|
| Max activities | **80** (popup editable, hard max **2000**) | Zip / archive size bound |
| Max week pages | **52** (~1 year) | Stops earlier after **4** consecutive empty weeks |
| DOM scroll rounds | 20 | Supplement only; week walk is primary |

`profile-meta.json` records `pagination.strategy: "athlete-week-interval"` and a sample of visited week labels.

## Drop into Shared State

Unzip at the Shared State workspace root (the folder that contains `athletes/`), e.g. `packages/shared-state/`:

```bash
cd /path/to/thomas-drd/packages/shared-state
unzip ~/Downloads/thomas-drd-reference.zip
# → athletes/thomas-drd/reference/...
```

Then open the Local Viewer with `?athlete=thomas-drd`. Re-scrape overwrites `reference/` only.

## Notes

- Athlete meta comes from page `__NEXT_DATA__` (`pageProps.athlete`).
- Activity rows come from week-interval XHR + optional feed scroll, then same-origin activity page enrich for sport/date/title (and stats when the session can see them).
- If Strava does not report logged-in / week fetches return 401, reload the athlete tab after signing in and scrape again.
- No network calls leave Strava except the download you save locally.

## Dev smoke test

```bash
node --test apps/scrape-extension/test/*.test.js
```
