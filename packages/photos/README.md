# `@thomas-drd/photos`

Local **Activity Photo** bank (stock / placeholder by sport × terrain) and a helper that assigns images into Shared State activity folders.

**No AI image generation** (spec §10 / glossary *Activity Photo*).

## Layout

```
packages/photos/
  bank/                         # versioned local bank (code repo)
    catalog.json
    <sport>/<terrain>/<id>.png
    <sport>/<terrain>/<id>.json # sidecar metadata
  src/                          # query + assign API
```

MVP sports: `trail`, `running`, `hiking`, `cycling`.

## Shared State convention

Assigned photos land under the Athlete Workspace (ADR 0001):

```
athletes/<athlete-id>/timeline/activities/<activity-id>/
  meta.json          # includes photos[] refs
  photos/            # copies (or symlinks) from the bank
    trail-mountain-01.png
```

`meta.json` photo refs (written by the helper; aligns with `@thomas-drd/shared-state` `TimelineActivityMeta.photoRefs`):

```json
{
  "sport": "trail",
  "start": "2026-04-12T07:00:00Z",
  "title": "Long trail",
  "photoRefs": ["photos/trail-mountain-01.png"]
}
```

Rich bank metadata (sport, terrain, license) stays in `bank/catalog.json` / sidecars — not duplicated into activity meta.

### Binaries (LFS / sibling)

Same binary convention as FIT artifacts (spec §4, ADR 0001):

| Approach | When |
|----------|------|
| **Git LFS** in the Shared State Repo | Track `**/photos/**/*.png` (and FIT) so clones stay light |
| **Sibling binaries folder** | Keep large media outside the lean git tree; keep `meta.json` refs; document the sibling path in the workspace `README.md` |

The **bank** itself ships in this code package (`packages/photos/bank`). Only **assigned** copies under each activity folder belong in the Shared State Repo (or its sibling binaries).

## Usage

```ts
import {
  assignPhotosToActivity,
  queryBank,
  selectPhotos,
  defaultBankRoot,
} from "@thomas-drd/photos";

// List bank entries for a sport
const trail = queryBank({ sport: "trail" });

// Attach 2 photos into an activity folder (updates meta.json)
const result = assignPhotosToActivity({
  activityDir: "athletes/demo/timeline/activities/2026-04-12-trail-long",
  sport: "trail",
  terrain: "mountain",
  count: 2,
  seed: "2026-04-12-trail-long", // deterministic
  mode: "copy", // or "symlink" for local-only workspaces
});
```

### CLI-ish one-liner (after build)

```bash
node -e "
import { assignPhotosToActivity } from './dist/index.js';
console.log(assignPhotosToActivity({
  activityDir: process.argv[1],
  sport: process.argv[2],
  terrain: process.argv[3],
  count: Number(process.argv[4] ?? 1),
}));
" /path/to/activity trail mountain 2
```

## Placeholders

v1 ships **solid-color PNG placeholders** (programmatic, `license: generated-placeholder`). Regenerate with:

```bash
npm run generate-placeholders
```

Replace or extend with license-safe stock (CC0 / cleared rights) using the same `PhotoMeta` schema; set `source: "stock"` and a real `license` / `attribution`.

## Out of scope

- AI image generation
- Scraping Strava media (not required for v1)
- Local Viewer UI (consumes `meta.json` / `photos/` from Shared State)
