# Strava Reference scrape (Chrome extension)

MV3 extension that scrapes a Strava **Reference Profile** using **your logged-in Chrome session** (no Playwright auth, no CDP, no cookie export).

Writes the same Shared State layout as `@thomas-drd/scrape`:

```
athletes/<athlete-id>/reference/profile-meta.json
athletes/<athlete-id>/reference/activity-archive/activities.json
athletes/<athlete-id>/reference/activity-archive/summary.json
```

Only `reference/` is produced. Athlete Identity / timeline / coach are never touched.

**Primary output:** Chrome **File System Access API** (`showDirectoryPicker`) writes those paths straight into a user-chosen Shared State root. **Zip download** remains an optional fallback.

The Playwright package under `packages/scrape` stays available for **fixture** seeds and anonymous public meta. Prefer this extension when the Reference Profile needs a real Strava login (friends / private-visible activities).

## Install (load unpacked) — Mac

1. Clone / pull `thomas-drd`, then open Chrome → `chrome://extensions`
2. Enable **Developer mode**
3. **Load unpacked** → select this folder:
   ```
   /Users/augustin/workspace/thomas-drd/apps/scrape-extension
   ```
4. After pulling extension fixes: on `chrome://extensions`, click **Reload** on “Thomas DRD — Strava Reference Scrape”, then hard-refresh the Strava athlete tab (`Cmd+R`) before scraping again.

## Pick Shared State once

Chrome cannot hard-code an absolute path; you choose the folder in a picker. Pick the workspace root that **contains** `athletes/` — for this Mac checkout:

```
/Users/augustin/workspace/thomas-drd/packages/shared-state
```

1. Open the extension popup → **Choose Shared State folder…** (opens a small window so the picker is not cancelled when the action popup closes).
2. Navigate to `packages/shared-state` and select it.
3. Chrome stores the **directory handle** in **IndexedDB** for this extension. Later scrapes reuse it. After a browser restart Chrome may prompt again: **Scrape** re-checks permission at the start of the click (before scraping) so `requestPermission` still has user activation. Do not expect a permission prompt mid-scrape.

Default Shared State athlete id in the popup: **`thomas-drd`**.

## Scrape

1. Log into [strava.com](https://www.strava.com) in the same Chrome profile.
2. Open the Reference Profile, e.g. `https://www.strava.com/athletes/63462279`.
3. Click the extension action → confirm **Athlete id** (default `thomas-drd`).
4. **Scrape → write folder** → files land at:
   ```
   packages/shared-state/athletes/thomas-drd/reference/profile-meta.json
   packages/shared-state/athletes/thomas-drd/reference/activity-archive/activities.json
   packages/shared-state/athletes/thomas-drd/reference/activity-archive/summary.json
   ```
5. Optional: **Zip download** if FS Access is unavailable or you prefer the old unzip flow.

Then open the Local Viewer with `?athlete=thomas-drd`. Re-scrape overwrites `reference/` only.

### Zip fallback

```bash
cd /Users/augustin/workspace/thomas-drd/packages/shared-state
unzip ~/Downloads/thomas-drd-reference.zip
# → athletes/thomas-drd/reference/...
```

## Extraction sources (efficiency path)

Logged-in athlete HTML (dump hooks from `https://www.strava.com/athletes/63462279`) embeds activity stats in React mounts. The extension prefers those over slow DOM scraping:

| Source | What it yields |
|--------|----------------|
| `data-react-class=MediaThumbnailList` / `AthleteProfileHeaderMediaGrid` → `data-react-props` | Activity objects: id, name, type, distance, times, elev, `start_date` |
| `data-react-class=Microfrontend` feed (`strava_feed` / `./App`) → `preFetchedEntries[].activity` | Feed activities with stats, map, `startDate`, `deviceName` |
| `meta[name=csrf-token]` | Sent as `X-CSRF-Token` on same-origin interval / enrich fetches |
| `link[rel=canonical]` / `og:url` | Athlete id fallback |
| `__NEXT_DATA__` `pageProps.athlete` | Athlete display meta when present |

`profile-meta.json` records `extractSources` and `pagination.strategy: "react-props+athlete-week-interval"`.

## Pagination (week intervals)

Strava’s athlete UI pages activities by **week** using a hash like:

```
https://www.strava.com/athletes/63462279#interval?interval=202601&interval_type=week&chart_type=miles&year_offset=0
```

The extension walks the same sequence **server-side** (logged-in cookies + CSRF when present):

```
GET /athletes/<id>/interval?interval=YYYYWW&interval_type=week&chart_type=miles&year_offset=0
```

starting at the current ISO week and stepping **backward** (`202601` → `202553` → …). Each interval body is parsed for the **same** `data-react-props` / feed entries / JSON models before falling back to activity-href regex. Per-activity HTML enrich runs **only** for incomplete rows (missing sport/date/stats).

### MVP caps

| Cap | Default | Notes |
|-----|---------|--------|
| Max activities | **80** (popup editable, hard max **2000**) | Archive size bound |
| Max week pages | **52** (~1 year) | Stops earlier after **4** consecutive empty weeks |
| DOM scroll rounds | 8 | Last-resort supplement when react-props + intervals are thin |

## Notes

- FS Access write path is unchanged (pick Shared State folder → write `reference/`).
- If Strava does not report logged-in / week fetches return 401, reload the athlete tab after signing in and scrape again.
- FS Access + IndexedDB handle persistence is Chromium-oriented; use zip on browsers without the API.
- No network calls leave Strava except an optional zip download you save locally.
- Do not commit HTML dumps, cookies, or CSRF tokens from a logged-in session.

## Dev smoke test

```bash
node --test apps/scrape-extension/test/*.test.js
```
