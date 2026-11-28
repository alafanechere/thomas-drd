# `@thomas-drd/shared-state`

TypeScript types and path helpers for the **Shared State** / **Athlete Workspace** layout (Fake Athlete spec §4, ADR 0001).

App code lives in this monorepo. Athlete data lives in a **separate** Shared State git repo. This package is the contract both sides use; it also ships a sample tree under `athletes/_example/`.

## Layout

```
athletes/
  <athlete-id>/
    identity.json
    present-cursor.json
    goals/
      current.md
      history/
    reference/
      profile-meta.json
      activity-archive/
        activities.json
        summary.json
    coach/
      plan.md
      notes.md
    timeline/
      activities/
        <activity-id>/
          meta.json
          activity.fit
          photos/
      life-events.json
    assets/
      identity-photo.*
```

Multi-athlete: one workspace repo may contain several ids under `athletes/`.

## Binaries: Git LFS or sibling folder

FIT artifacts and Activity Photos are large. Pick **one** convention per Shared State repo and document it in that repo’s root `README.md`.

### Option A — Git LFS (default recommendation)

Track FIT and image binaries with LFS so collaborators get them via normal `git pull` after `git lfs install`.

Example `.gitattributes` at the Shared State repo root:

```gitattributes
*.fit filter=lfs diff=lfs merge=lfs -text
*.FIT filter=lfs diff=lfs merge=lfs -text
athletes/*/timeline/activities/*/photos/** filter=lfs diff=lfs merge=lfs -text
athletes/*/assets/** filter=lfs diff=lfs merge=lfs -text
```

Keep JSON/Markdown metadata in normal git; only binaries go through LFS.

### Option B — Sibling binaries folder (light git)

Keep the Shared State git tree metadata-only. Store binaries in a sibling directory next to the clone (same relative layout, not committed):

```
my-athlete-workspace/          # git repo (JSON + md)
my-athlete-workspace-binaries/ # sibling, not in git
  athletes/<id>/timeline/activities/<aid>/activity.fit
  athletes/<id>/timeline/activities/<aid>/photos/...
  athletes/<id>/assets/...
```

In metadata, keep the same relative paths as Option A. Tools resolve binaries by checking the git tree first, then the sibling root (env `FAKE_ATHLETE_BINARIES_ROOT` or `<workspace>-binaries` next to the clone).

Do **not** mix both conventions for the same athlete without documenting which path wins.

## Sample skeleton

`athletes/_example/` is a reserved sample id (ignored by `listAthleteIds` unless `includeReserved: true`). Copy it when initializing a real athlete folder; replace placeholder content with user-authored identity and scrape/coach outputs.

## Usage

```ts
import {
  athleteLayoutPaths,
  hasActivityArchive,
  listAthleteIds,
} from "@thomas-drd/shared-state";

const root = "/path/to/shared-state-repo";
const ids = listAthleteIds(root);
const paths = athleteLayoutPaths("alex");
const unlocked = hasActivityArchive(root, "alex");
```
