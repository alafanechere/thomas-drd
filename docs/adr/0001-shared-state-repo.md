# ADR 0001: Shared State Repo for Fake Athlete data

## Context
Two people need the same Fake Athlete without multi-user accounts. Binaries (FIT, photos) are large.

## Decision
Persist logical state in a dedicated git Shared State Repo; keep FIT/photos via Git LFS or a sibling folder convention. Keep the app code in a separate repo.

## Reason
Git sync is enough for a two-person workflow; mixing app code with athlete data and large binaries would hurt iteration and reviews.
