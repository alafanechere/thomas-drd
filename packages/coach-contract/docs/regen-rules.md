# Goal + Present Cursor — regeneration rules

Implements [issue #8](https://github.com/alafanechere/thomas-drd/issues/8), spec §7, ADR 0004.

## Rules (v1 = batch + regenerate)

1. Activities / segments with `date` **strictly before** Present Cursor → **keep**.
2. Plan + Synthetic Timeline **from** Present Cursor (inclusive) → **regenerate** via external Coach re-run.
3. Activity Archive seed is **not** opaque-rewritten.
4. After Goal change → trigger Coach; divergence point = Present Cursor.
5. No live day-by-day simulation; no in-app LLM.

Library mirror: `REGEN_RULES`, `partitionTimelineByPresentCursor`, `buildRegenPlanStub`.

## Library / CLI stubs

```bash
# Print (or --out) a regen plan stub: keep vs delete/replace activity ids
npx coach-contract regen --root /path/to/shared-state --athlete alice --goal-changed
```

The CLI **does not** call a model. It partitions existing timeline metas and documents which paths the external Coach must rewrite (`coach/plan.md`, `coach/notes.md`, `timeline/activities/`, `timeline/life-events.json`).

Life Events ending strictly before Present Cursor are retained; overlapping / future ones are marked for replacement.
