import path from "node:path";

/**
 * Absolute root of the Shared State / Athlete Workspace.
 * Override with SHARED_STATE_PATH; otherwise use the bundled sample.
 */
export function getSharedStateRoot(): string {
  const configured = process.env.SHARED_STATE_PATH?.trim();
  if (configured) {
    return path.resolve(configured);
  }
  return path.resolve(process.cwd(), "sample-shared-state");
}
