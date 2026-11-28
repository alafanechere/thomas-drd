import assert from "node:assert/strict";
import { mkdtemp, mkdir, writeFile, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { describe, it } from "node:test";

const packageRoot = fileURLToPath(new URL("..", import.meta.url));

async function seedAthlete(root: string, athleteId: string): Promise<void> {
  const base = join(root, "athletes", athleteId);
  await mkdir(join(base, "timeline", "activities", "old"), { recursive: true });
  await mkdir(join(base, "timeline", "activities", "new"), { recursive: true });
  await mkdir(join(base, "goals"), { recursive: true });
  await writeFile(
    join(base, "present-cursor.json"),
    `${JSON.stringify({ date: "2026-02-01" }, null, 2)}\n`,
  );
  await writeFile(join(base, "goals", "current.md"), "Finish UTMB\n");
  await writeFile(
    join(base, "timeline", "activities", "old", "meta.json"),
    `${JSON.stringify(
      {
        id: "old",
        sport: "running",
        start: "2026-01-15T08:00:00Z",
        date: "2026-01-15",
        title: "Old run",
      },
      null,
      2,
    )}\n`,
  );
  await writeFile(
    join(base, "timeline", "activities", "new", "meta.json"),
    `${JSON.stringify(
      {
        id: "new",
        sport: "trail",
        start: "2026-02-10T08:00:00Z",
        date: "2026-02-10",
        title: "New trail",
      },
      null,
      2,
    )}\n`,
  );
}

describe("CLI smoke", () => {
  it("regen + life-events against a temp Shared State", async () => {
    const root = await mkdtemp(join(tmpdir(), "coach-contract-cli-"));
    await seedAthlete(root, "demo");

    const regen = spawnSync(
      process.execPath,
      [
        "--import",
        "tsx",
        join(packageRoot, "src/cli/index.ts"),
        "regen",
        "--root",
        root,
        "--athlete",
        "demo",
        "--goal-changed",
      ],
      { encoding: "utf8", cwd: packageRoot },
    );
    assert.equal(regen.status, 0, regen.stderr);
    const plan = JSON.parse(regen.stdout);
    assert.deepEqual(plan.keepActivityIds, ["old"]);
    assert.deepEqual(plan.deleteOrReplaceActivityIds, ["new"]);

    const le = spawnSync(
      process.execPath,
      [
        "--import",
        "tsx",
        join(packageRoot, "src/cli/index.ts"),
        "life-events",
        "--root",
        root,
        "--athlete",
        "demo",
        "--from",
        "2026-02-01",
        "--to",
        "2026-08-01",
        "--seed",
        "3",
      ],
      { encoding: "utf8", cwd: packageRoot },
    );
    assert.equal(le.status, 0, le.stderr);
    const file = join(
      root,
      "athletes",
      "demo",
      "timeline",
      "life-events.json",
    );
    const parsed = JSON.parse(await readFile(file, "utf8"));
    assert.equal(parsed.version, 1);
    assert.ok(Array.isArray(parsed.events));
  });
});
