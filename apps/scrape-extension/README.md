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

## Install (load unpacked)

1. Open Chrome → `chrome://extensions`
2. Enable **Developer mode**
3. **Load unpacked** → select this folder:
   ```
   apps/scrape-extension
   ```
   (absolute path example: `…/thomas-drd/apps/scrape-extension`)

## Scrape

1. Log into [strava.com](https://www.strava.com) in the same Chrome profile.
2. Open the Reference Profile, e.g. `https://www.strava.com/athletes/63462279`.
3. Click the extension action → confirm **Athlete id** (default `thomas-drd`).
4. **Scrape current tab** → save the downloaded zip (`thomas-drd-reference.zip`).

## Drop into Shared State

Unzip at the Shared State workspace root (the folder that contains `athletes/`), e.g. `packages/shared-state/`:

```bash
cd /path/to/thomas-drd/packages/shared-state
unzip ~/Downloads/thomas-drd-reference.zip
# → athletes/thomas-drd/reference/...
```

Then open the Local Viewer with `?athlete=thomas-drd`. Re-scrape overwrites `reference/` only.

## Notes

- Extraction uses page `__NEXT_DATA__`, the visible feed (after a short scroll), and same-origin fetches of activity pages with your session cookies.
- If Strava does not report logged-in, reload the athlete tab after signing in and scrape again.
- Caps at 80 activities by default (editable in the popup) to keep MVP scrapes snappy.
- No network calls leave Strava except the download you save locally.

## Dev smoke test

```bash
node --test apps/scrape-extension/test/*.test.js
```
