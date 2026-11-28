# Life Events — automatic interruptions

Implements [issue #9](https://github.com/alafanechere/thomas-drd/issues/9), spec §8.

## File

`athletes/<id>/timeline/life-events.json`:

```json
{
  "version": 1,
  "events": [
    {
      "id": "le-1-injury",
      "type": "injury",
      "startDate": "2026-03-01",
      "endDate": "2026-03-14",
      "title": "Injury layoff",
      "origin": "automatic",
      "notes": "…"
    }
  ]
}
```

Impacted activities may set `lifeEventId` on `meta.json`.

## Types & probabilities (defaults)

| Type | Weight | Duration (days) | Expected / year |
|------|--------|-----------------|-----------------|
| injury | 0.35 | 7–28 | 1.2 |
| illness | 0.30 | 3–10 | 1.5 |
| vacation | 0.35 | 5–14 | 2.0 |

See `LIFE_EVENT_TYPE_RULES`. Generation is seeded (`createRng`) so Coach/CLI runs are reproducible. Events do not overlap and respect a default min gap (21 days).

## CLI

```bash
npx coach-contract life-events \
  --root /path/to/shared-state \
  --athlete alice \
  --from 2026-01-01 \
  --to 2026-12-31 \
  --seed 42 \
  --locale fr
```

Writes `timeline/life-events.json`. Events kept before Present Cursor are retained when present-cursor is readable. Use `--dry-run` to print without writing.

v1: **automatic only** — no manual pause API in this package.
