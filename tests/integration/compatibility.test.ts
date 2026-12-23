import fs from "node:fs/promises";
import path from "node:path";
import { describe, expect, it } from "vitest";

import type { SkillIndex } from "../../src/lib/types.js";
import { runCliFailure, runCliSuccess } from "../helpers/cli.js";
import { testEnv } from "../setup.js";

const add = ["add", "demo/tools", "--skill", "tool", "--agents", "codex"];
const change = { env: { SKILLBOX_TEST_FILES: "changed" } };
describe("v1 CLI compatibility", () => {
  it.each([
    ["--version", "version"],
    ["--help", "help"],
  ])("emits JSON for %s", async (flag, command) => {
    const result = await runCliSuccess([flag, "--json"]);
    expect(result.json).toMatchObject({
      ok: true,
      command,
      data: { [command]: expect.any(String) },
    });
    expect(result.stderr).toBe("");
  });
  it("uses one shared project target and preserves both agent filters", async () => {
    const cwd = testEnv.projectDir;
    const args = [...add.slice(0, -1), "codex,amp"];
    await runCliSuccess(["config", "set", "--default-scope", "project"]);
    const preview = await runCliSuccess([...args, "--dry-run"], { cwd });
    expect(preview.stdout).toContain("codex,amp [shared]");
    await runCliSuccess(args, { cwd });
    const target = path.join(cwd, ".agents/skills/tool");
    for (const agent of ["codex", "amp"]) {
      const { json } = await runCliSuccess(["list", "--agents", agent, "--json"]);
      expect(json).toMatchObject({
        data: {
          skills: [
            { name: "tool", installs: [{ agent: "codex", alsoFor: ["amp"], path: target }] },
          ],
        },
      });
    }
    await runCliSuccess(["update", "tool"], change);
    await runCliSuccess(["rollback", "tool"]);
    await runCliSuccess(["remove", "tool"]);
    expect(await testEnv.fileExists(target)).toBe(false);
  });
  it("keeps existing Codex targets at the pre-v1 path", async () => {
    await runCliSuccess(add);
    const file = path.join(testEnv.configDir, "index.json");
    const index = await testEnv.readJson<SkillIndex>(file);
    const target = index.skills[0].installs![0];
    const current = target.path;
    const old = path.join(testEnv.testRoot, ".codex/skills/tool");
    await fs.mkdir(path.dirname(old), { recursive: true });
    await fs.rename(current, old);
    target.path = old;
    await fs.writeFile(file, JSON.stringify(index));
    const { json } = await runCliSuccess([...add, "--dry-run", "--json"]);
    expect(json).toMatchObject({
      data: { plans: [{ targets: [{ path: old }], sharedPaths: [] }] },
    });
    await runCliSuccess(add);
    await runCliSuccess(["update", "tool"], change);
    expect(await fs.readFile(path.join(old, "scripts/tool"), "utf8")).toBe("second");
    await runCliSuccess(["rollback", "tool"]);
    await runCliSuccess(["disable", "tool"]);
    await runCliSuccess(["enable", "tool"]);
    expect(await fs.readFile(path.join(old, "scripts/tool"), "utf8")).toBe("first");
    expect(await testEnv.fileExists(current)).toBe(false);
    await runCliSuccess(["remove", "tool"]);
    expect(await testEnv.fileExists(old)).toBe(false);
  });
  it("reads the default branch and discovers skills under .agents/skills", async () => {
    const { json } = await runCliSuccess([
      "add",
      "demo/shared",
      "--agents",
      "claude",
      "--dry-run",
      "--json",
    ]);
    expect(json).toMatchObject({
      data: { plans: [{ source: { ref: "trunk", path: ".agents/skills/shared" } }] },
    });
  });
  it("explains GitHub rate limits in one JSON error", async () => {
    const result = await runCliFailure([...add, "--dry-run", "--json"], {
      env: { SKILLBOX_TEST_LIMIT: "1" },
    });
    expect(result.json).toMatchObject({
      ok: false,
      command: "add",
      error: {
        message: expect.stringContaining("GitHub API rate limit reached. Retry after 2030-01-01"),
      },
    });
    expect(result.stderr).toBe("");
  });
  it("rejects changes to a shared target the user owns", async () => {
    const target = path.join(testEnv.testRoot, ".agents/skills/tool");
    await fs.mkdir(target, { recursive: true });
    const file = path.join(target, "SKILL.md");
    await fs.writeFile(file, "existing");
    await runCliFailure([...add, "--dry-run"]);
    await runCliFailure(add);
    expect(await fs.readFile(file, "utf8")).toBe("existing");
  });
});
