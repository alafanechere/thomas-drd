import assert from "node:assert/strict";
import { mkdtemp, mkdir, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import test from "node:test";
import {
  defaultSharedStateWorkspace,
  findSharedStateRoot,
} from "../dist/index.js";

test("findSharedStateRoot walks up from package-like cwd", async () => {
  const root = await mkdtemp(join(tmpdir(), "scrape-ws-"));
  try {
    const shared = join(root, "packages", "shared-state");
    const packageCwd = join(root, "apps", "scrape-chrome");
    await mkdir(shared, { recursive: true });
    await mkdir(packageCwd, { recursive: true });
    await writeFile(join(root, "pnpm-workspace.yaml"), "packages:\n  - apps/*\n");

    assert.equal(findSharedStateRoot(packageCwd), shared);
    assert.equal(findSharedStateRoot(root), shared);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("defaultSharedStateWorkspace ignores nested packages under package cwd", async () => {
  const root = await mkdtemp(join(tmpdir(), "scrape-ws-def-"));
  try {
    const shared = join(root, "packages", "shared-state");
    const packageCwd = join(root, "apps", "scrape-chrome");
    const nestedTrap = join(packageCwd, "packages", "shared-state");
    await mkdir(shared, { recursive: true });
    await mkdir(nestedTrap, { recursive: true });
    await mkdir(join(packageCwd, "dist"), { recursive: true });
    await writeFile(join(root, "pnpm-workspace.yaml"), "packages:\n  - apps/*\n");

    // Simulate CLI module living under apps/scrape-chrome/dist/cli.js while cwd
    // is the package dir (pnpm --filter run).
    const moduleUrl = pathToFileURL(join(packageCwd, "dist", "cli.js")).href;
    const resolved = defaultSharedStateWorkspace(packageCwd, moduleUrl);
    assert.equal(resolved, shared);
    assert.notEqual(resolved, nestedTrap);
    assert.notEqual(resolved, resolve(packageCwd, "packages/shared-state"));
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
