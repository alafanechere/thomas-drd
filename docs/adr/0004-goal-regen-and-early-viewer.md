# ADR 0004: Early Viewer and Goal-driven regeneration

## Context
Users want to browse as soon as a Reference Profile is scraped, and to change Goals after a timeline exists.

## Decision
Local Viewer unlocks once the Activity Archive is present. Changing Goals triggers Coach Agent re-run and regenerates the Synthetic Timeline from the divergence point (not a full opaque rewrite without retention of prior archive seed).

## Reason
Supports iterative storytelling and coaching without blocking UX on a full generate pass.
