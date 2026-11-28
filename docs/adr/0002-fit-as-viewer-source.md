# ADR 0002: FIT as Local Viewer source of truth

## Context
Synthetic activities need map/curves in the Local Viewer and portable files later.

## Decision
Every activity produces a FIT Artifact that the Local Viewer reads; no parallel stub format as the primary store.

## Reason
One rich format avoids dual maintenance and matches how real devices export endurance activities.
