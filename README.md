# Fake Athlete (`thomas-drd`)

Monorepo for the Fake Athlete local app. Product source of truth: [docs/fake-athlete-spec.md](docs/fake-athlete-spec.md). Terms: [docs/GLOSSARY.md](docs/GLOSSARY.md). Architecture decisions: [docs/adr/](docs/adr/).

App code lives here. Athlete data lives in a separate **Shared State** git repo (ADR 0001). Layout types and helpers ship in `@thomas-drd/shared-state`.

## Packages

| Path | Package | Role |
|------|---------|------|
| [apps/web](apps/web) | `@thomas-drd/web` | Local Viewer (Next.js) — Feed, Detail, Profile, Goals/Plan + FR/EN |
| [apps/scrape-chrome](apps/scrape-chrome) | `@thomas-drd/scrape-chrome` | Playwright CDP — attach to logged-in Chrome → Shared State `reference/` (no Google OAuth automation) |
| [packages/shared-state](packages/shared-state) | `@thomas-drd/shared-state` | Athlete Workspace schema, path helpers, sample `athletes/_example/`, LFS/binaries convention |
| [packages/scrape](packages/scrape) | `@thomas-drd/scrape` | Playwright scrape / fixture seed into Shared State `reference/` (anonymous / no CDP login) |
| [packages/photos](packages/photos) | `@thomas-drd/photos` | Local Activity Photo bank (sport×terrain) + assignment into activity `photos/` / `photoRefs` |

## Docs

- [Spec — Fake Athlete (MVP)](docs/fake-athlete-spec.md)
- [Glossary](docs/GLOSSARY.md)
- [ADR 0001 — Shared State Repo](docs/adr/0001-shared-state-repo.md)
- [ADR 0002 — FIT as Viewer source](docs/adr/0002-fit-as-viewer-source.md)
- [ADR 0003 — Coach via Shared State](docs/adr/0003-coach-via-shared-state.md)
- [ADR 0004 — Goal regen & early Viewer](docs/adr/0004-goal-regen-and-early-viewer.md)

## Setup

```bash
pnpm install
pnpm --filter @thomas-drd/shared-state build
pnpm dev
```

Opens the Local Viewer on [http://localhost:3000](http://localhost:3000). By default it reads `packages/shared-state` (athlete `_example` scrape fixture). Override with `SHARED_STATE_PATH=/path/to/shared-state-repo`. See [apps/web/README.md](apps/web/README.md).

## Shared State binaries

FIT and photos: Git LFS **or** sibling folder outside the light git tree. Full convention: [packages/shared-state/README.md](packages/shared-state/README.md).
