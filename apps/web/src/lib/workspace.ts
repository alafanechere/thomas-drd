import path from "node:path";
import { existsSync } from "node:fs";

/**
 * Absolute root of the Shared State / Athlete Workspace.
 *
 * Resolution order:
 * 1. `SHARED_STATE_PATH` (absolute or relative)
 * 2. monorepo `packages/shared-state` (ships `athletes/_example` scrape fixture)
 * 3. `apps/web/sample-shared-state` (richer local demo with timeline + FIT stubs)
 */
export function getSharedStateRoot(): string {
  const configured = process.env.SHARED_STATE_PATH?.trim();
  if (configured) {
    return path.resolve(configured);
  }

  const fromWeb = path.resolve(process.cwd(), "../../packages/shared-state");
  const fromRepoRoot = path.resolve(process.cwd(), "packages/shared-state");
  if (existsSync(path.join(fromWeb, "athletes"))) return fromWeb;
  if (existsSync(path.join(fromRepoRoot, "athletes"))) return fromRepoRoot;

  return path.resolve(process.cwd(), "sample-shared-state");
}
