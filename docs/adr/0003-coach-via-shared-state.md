# ADR 0003: Coach Agent outside the app via Shared State Repo

## Context
The Coach Agent needs rich reasoning; embedding LLM calls in the local app couples secrets, cost, and iteration to the UI process.

## Decision
Run the Coach Agent as an external process (e.g. Cursor). It reads/writes the Shared State Repo; the Local Viewer only consumes the resulting plan and timeline.

## Reason
Keeps the web app simple, makes coaching iterable without redeploying UI, and fits the two-person git-synced workflow.
