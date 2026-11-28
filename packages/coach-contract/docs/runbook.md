# Coach Agent runbook (external)

How to run a Coach Agent against a Shared State Repo without any in-app LLM.

## Prerequisites

1. Shared State Repo with `athletes/<id>/` layout (issue #2).
2. Activity Archive present under `reference/activity-archive/` (issue #3).
3. `goals/current.md` and `present-cursor.json` set by the user / Local Viewer.
4. This package available (`packages/coach-contract`) for path/schema helpers.

## Steps

1. **Inspect regen impact** (optional, after Goal or cursor change):

   ```bash
   cd packages/coach-contract
   npm run cli -- regen --root "$SHARED_STATE" --athlete "$ID" --goal-changed --out /tmp/regen-plan.json
   ```

2. **Launch external Coach** (Cursor agent, script, etc.) with a prompt that:
   - Reads paths in `COACH_READ_PATHS`
   - Treats Activity Archive as Fake Athlete history
   - Writes `coach/plan.md`, `coach/notes.md`, synthetic `timeline/activities/*/meta.json`
   - Places automatic Life Events (or run the life-events CLI first as a seed)

3. **Seed Life Events** (deterministic helper):

   ```bash
   npm run cli -- life-events --root "$SHARED_STATE" --athlete "$ID" \
     --from "$CURSOR" --to "$HORIZON" --seed 7 --locale fr
   ```

4. **FIT + photos** are separate packages (issues #5–#6). Coach may leave `activity.fit` / photos for those pipelines.

5. Local Viewer only **consumes** the written files — never calls an LLM.

## Prompt skeleton

```
You are the Fake Athlete Coach Agent. Read only the Shared State athlete folder.
Treat reference/activity-archive as this athlete’s history.
Honor present-cursor.json: keep timeline activities strictly before that date;
regenerate plan + timeline from that date. MVP sports only: trail, running, hiking, cycling.
Insert automatic Life Events (injury/vacation/illness). Write coach/plan.md, coach/notes.md,
timeline/activities/<id>/meta.json, and timeline/life-events.json. No Strava upload.
```
