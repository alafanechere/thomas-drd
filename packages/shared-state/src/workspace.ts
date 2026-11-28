import { readdirSync, existsSync, statSync } from "node:fs";
import { join } from "node:path";
import { ATHLETES_DIR, athleteLayoutPaths, requiredAthleteInitPaths } from "./paths.js";
import type { AthleteWorkspaceInfo } from "./types.js";

const RESERVED_ATHLETE_IDS = new Set(["_example"]);

/**
 * List athlete ids under `athletes/` (directories only).
 * By default skips reserved sample ids such as `_example`.
 */
export function listAthleteIds(
  workspaceRoot: string,
  options: { includeReserved?: boolean } = {},
): string[] {
  const dir = join(workspaceRoot, ATHLETES_DIR);
  if (!existsSync(dir)) return [];

  return readdirSync(dir)
    .filter((name) => {
      const full = join(dir, name);
      if (!statSync(full).isDirectory()) return false;
      if (!options.includeReserved && RESERVED_ATHLETE_IDS.has(name)) return false;
      return true;
    })
    .sort();
}

export function getWorkspaceInfo(
  workspaceRoot: string,
  options?: { includeReserved?: boolean },
): AthleteWorkspaceInfo {
  return {
    workspaceRoot,
    athleteIds: listAthleteIds(workspaceRoot, options),
  };
}

/** Absolute path for a layout-relative path from {@link athleteLayoutPaths}. */
export function resolveInWorkspace(workspaceRoot: string, relativePath: string): string {
  return join(workspaceRoot, ...relativePath.split("/"));
}

/**
 * Returns missing relative paths for the athlete init layout (spec §4 happy path 1–2).
 * Does not require a populated Activity Archive or timeline FIT files.
 */
export function missingAthleteInitPaths(workspaceRoot: string, athleteId: string): string[] {
  return requiredAthleteInitPaths(athleteId).filter(
    (rel) => !existsSync(resolveInWorkspace(workspaceRoot, rel)),
  );
}

export function hasAthleteInitLayout(workspaceRoot: string, athleteId: string): boolean {
  return missingAthleteInitPaths(workspaceRoot, athleteId).length === 0;
}

/**
 * True when Activity Archive seed files exist (Local Viewer unlock, ADR 0004).
 * Does not validate JSON contents.
 */
export function hasActivityArchive(workspaceRoot: string, athleteId: string): boolean {
  const { activitiesJson, summaryJson } = athleteLayoutPaths(athleteId);
  return (
    existsSync(resolveInWorkspace(workspaceRoot, activitiesJson)) &&
    existsSync(resolveInWorkspace(workspaceRoot, summaryJson))
  );
}
