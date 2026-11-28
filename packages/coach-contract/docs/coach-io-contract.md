# Coach Agent — Shared State I/O contract

Implements [issue #7](https://github.com/alafanechere/thomas-drd/issues/7), spec §6, ADR 0003.

The **Coach Agent** is an **external** process (e.g. Cursor). It reads and writes only the Shared State Repo. The Local Viewer consumes `coach/plan.md` + Synthetic Timeline; it never embeds an LLM API in v1.

## Athlete root

All paths below are relative to `athletes/<athlete-id>/` inside the Shared State Repo.

## Reads

| Path | Format | Role |
|------|--------|------|
| `identity.json` | JSON (`AthleteIdentitySchema`) | Context only — user-authored persona |
| `present-cursor.json` | `{ "date": "YYYY-MM-DD" }` | Divergence / “today” |
| `goals/current.md` | Markdown (free text Goal) | Objective for the plan |
| `reference/activity-archive/activities.json` | JSON archive | **Treat as Fake Athlete history** (seed) |
| `reference/activity-archive/summary.json` | JSON aggregates | Volumes / sports mix |
| `timeline/activities/*/meta.json` | Companion metas | Existing timeline before Present Cursor |
| `timeline/life-events.json` | `{ version, events[] }` | Prior automatic interruptions |

Constants: `COACH_READ_PATHS` in `@fake-athlete/coach-contract`.

## Writes

| Path | Format | Role |
|------|--------|------|
| `coach/plan.md` | Markdown | Training plan (MVP sports only) |
| `coach/notes.md` | Markdown | Rationale / Life Events chosen |
| `timeline/activities/<id>/meta.json` | `ActivityMetaSchema` | Synthetic activity index |
| `timeline/activities/<id>/activity.fit` | FIT binary | Produced by FIT pipeline (issue #5); Coach may create placeholder dirs + meta |
| `timeline/life-events.json` | `LifeEventsFileSchema` | Automatic interruptions |

Constants: `COACH_WRITE_PATHS`.

## Hard rules

1. Activity Archive = historical seed of the Fake Athlete — do not rewrite on Goal change.
2. Plan must stay within MVP sports: `trail`, `running`, `hiking`, `cycling`.
3. Insert Life Events automatically (see `docs/life-events.md`); no manual pause UI in v1.
4. On regen, keep timeline segments **strictly before** Present Cursor; regenerate **from** Present Cursor (see `docs/regen-rules.md`).
5. No in-app LLM — this package only validates schemas and provides library/CLI stubs.

## Schemas

Zod schemas are exported from the package entrypoint. JSON Schema dumps can be derived by consumers; the TypeScript/Zod definitions are the source of truth for this package.
