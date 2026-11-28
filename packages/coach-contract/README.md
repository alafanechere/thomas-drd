# `@fake-athlete/coach-contract`

Standalone package covering GitHub issues **#7–#9**:

| Issue | Deliverable |
|-------|-------------|
| [#7](https://github.com/alafanechere/thomas-drd/issues/7) | File schemas + I/O docs for Coach Agent via Shared State |
| [#8](https://github.com/alafanechere/thomas-drd/issues/8) | Present Cursor + Goal regen rules as library/CLI stubs (no in-app LLM) |
| [#9](https://github.com/alafanechere/thomas-drd/issues/9) | Life Events auto rules/probabilities writing `life-events.json` |

## Install / build

```bash
cd packages/coach-contract
npm install
npm run build
npm test
```

## Library

```ts
import {
  resolveAthletePaths,
  buildRegenPlanStub,
  generateLifeEvents,
  writeLifeEventsFile,
  COACH_READ_PATHS,
} from "@fake-athlete/coach-contract";
```

## CLI

```bash
npm run cli -- regen --root ../shared-state --athlete demo
npm run cli -- life-events --root ../shared-state --athlete demo \
  --from 2026-01-01 --to 2026-06-30 --seed 1
```

## Docs

- [Coach I/O contract](./docs/coach-io-contract.md)
- [Regen rules](./docs/regen-rules.md)
- [Life Events](./docs/life-events.md)
- [External Coach runbook](./docs/runbook.md)
