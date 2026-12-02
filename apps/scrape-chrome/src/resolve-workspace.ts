import { existsSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const WORKSPACE_MARKER = "pnpm-workspace.yaml";
const SHARED_STATE_DIR = "packages/shared-state";

/**
 * Walk parents of `start` looking for a monorepo root that contains
 * `pnpm-workspace.yaml` and `packages/shared-state`.
 */
export function findSharedStateRoot(start: string): string | null {
  let dir = resolve(start);
  for (let i = 0; i < 12; i++) {
    const candidate = join(dir, SHARED_STATE_DIR);
    if (existsSync(join(dir, WORKSPACE_MARKER)) && existsSync(candidate)) {
      return candidate;
    }
    const parent = dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  return null;
}

/**
 * Default Shared State root for the Chrome CDP CLI.
 *
 * Prefer the monorepo `packages/shared-state` discovered from:
 *   1. process.cwd() (works when invoked from repo root)
 *   2. this package's install location (works when pnpm sets cwd to apps/scrape-chrome)
 *
 * Fall back to `cwd/packages/shared-state` only if no monorepo root is found
 * (keeps relative layout for ad-hoc checkouts).
 */
export function defaultSharedStateWorkspace(
  cwd: string = process.cwd(),
  fromModuleUrl: string = import.meta.url,
): string {
  const fromCwd = findSharedStateRoot(cwd);
  if (fromCwd) return fromCwd;

  try {
    const moduleDir = dirname(fileURLToPath(fromModuleUrl));
    const fromPackage = findSharedStateRoot(moduleDir);
    if (fromPackage) return fromPackage;
  } catch {
    /* ignore non-file URLs in odd test hosts */
  }

  return resolve(cwd, SHARED_STATE_DIR);
}
