import fs from "node:fs/promises";
import path from "node:path";
import { describe, expect, it } from "vitest";

import { treeChecksum } from "../../src/lib/managed-files.js";
import { runCliFailure, runCliSuccess } from "../helpers/cli.js";
import { testEnv } from "../setup.js";

const add = ["add", "demo/tools", "--skill", "tool", "--agents", "claude"];
const update = ["update", "tool", "--json"];
const rollback = ["rollback", "tool", "--json"];
const changed = { env: { SKILLBOX_TEST_FILES: "changed" } };
const offline = { env: { SKILLBOX_TEST_OFFLINE: "1" } };
const previous = () => path.join(testEnv.configDir, "rollback/tool");
const stored = () => path.join(testEnv.skillsDir, "tool");

describe("local rollback", () => {
  it("restores one exact version offline to links and copies while retaining the tracking branch", async () => {
    await runCliSuccess(add);
    await runCliSuccess(["config", "set", "--install-mode", "copy"]);
    await runCliSuccess(["add", "demo/tools", "--skill", "tool", "--agents", "codex"]);
    const first = await treeChecksum(stored());
    await runCliFailure(rollback);
    const result = await runCliSuccess(update, changed);
    expect(result.json).toMatchObject({ data: { results: [{ rollbackAvailable: true }] } });
    expect(await fs.readdir(previous())).toEqual([first]);
    await runCliSuccess(update, changed);
    const before = await treeChecksum(testEnv.configDir);
    const preview = await runCliSuccess([...rollback, "--dry-run"], offline);
    expect(preview.json).toMatchObject({
      ok: true,
      command: "rollback",
      data: { dryRun: true, restored: false, targets: [{ mode: "symlink" }, { mode: "copy" }] },
    });
    expect(await treeChecksum(testEnv.configDir)).toBe(before);
    const restored = await runCliSuccess(rollback, offline);
    expect(restored.json).toMatchObject({ data: { restored: true, revision: "a".repeat(40) } });
    expect(await treeChecksum(stored())).toBe(first);
    expect(await treeChecksum(path.join(testEnv.testRoot, ".agents/skills/tool"))).toBe(first);
    expect(await fs.readFile(path.join(testEnv.agentSkillsDir, "tool/scripts/tool"), "utf8")).toBe(
      "first"
    );
    expect(await fs.readdir(previous())).toEqual([]);
    await runCliFailure(rollback);
    expect((await runCliSuccess(["status", "--json"], changed)).json).toMatchObject({
      data: { outdated: 1 },
    });
  });
  it("preserves the last good version on failure, replaces it on success and discards it on removal", async () => {
    await runCliSuccess(add);
    await runCliSuccess(update, changed);
    const before = await treeChecksum(testEnv.configDir);
    await runCliFailure(update, { env: { SKILLBOX_TEST_MISSING_FILE: "scripts/tool" } });
    expect(await treeChecksum(testEnv.configDir)).toBe(before);
    const second = await treeChecksum(stored());
    await runCliSuccess(update);
    expect(await fs.readdir(previous())).toEqual([second]);
    await runCliSuccess(["remove", "tool"]);
    expect(await fs.readdir(previous())).toEqual([]);
  });
  it.each(["stored", "copy", "saved"])(
    "rejects edits in the %s files before making changes",
    async (target) => {
      await runCliSuccess(["config", "set", "--install-mode", "copy"]);
      await runCliSuccess(add);
      await runCliSuccess(update, changed);
      const directory =
        target === "stored"
          ? stored()
          : target === "copy"
            ? path.join(testEnv.agentSkillsDir, "tool")
            : path.join(previous(), (await fs.readdir(previous()))[0]);
      const file = path.join(directory, "scripts/tool");
      await fs.writeFile(file, "user edits");
      const before = await treeChecksum(testEnv.configDir);
      const failure = await runCliFailure(rollback, offline);
      expect(failure.json).toMatchObject({
        ok: false,
        command: "rollback",
        error: { message: expect.stringContaining("modified") },
      });
      expect(await treeChecksum(testEnv.configDir)).toBe(before);
      expect(await fs.readFile(file, "utf8")).toBe("user edits");
    }
  );
  it("preserves a disabled skill and metadata edited after an update", async () => {
    await runCliSuccess(add);
    await runCliSuccess(update, changed);
    await runCliSuccess(["disable", "tool"]);
    await runCliSuccess(["meta", "set", "tool", "--tag", "keep"]);
    expect((await runCliSuccess(rollback, offline)).json).toMatchObject({
      data: { disabled: true, targets: [] },
    });
    expect(await fs.readdir(testEnv.agentSkillsDir)).toEqual([]);
    expect(await testEnv.readJson(path.join(stored(), "skill.json"))).toMatchObject({
      tags: ["keep"],
    });
    await runCliSuccess(["enable", "tool"]);
    expect(await fs.readFile(path.join(testEnv.agentSkillsDir, "tool/scripts/tool"), "utf8")).toBe(
      "first"
    );
  });
  it("restores a direct URL without downloading it again", async () => {
    const url =
      "https://raw.githubusercontent.com/vercel-labs/agent-skills/main/skills/web-design-guidelines/SKILL.md";
    await runCliSuccess(["add", url, "--name", "guide"]);
    const dir = path.join(testEnv.skillsDir, "guide");
    const first = await treeChecksum(dir);
    await runCliSuccess(["update", "guide"], { env: { SKILLBOX_TEST_REVISION: "2" } });
    expect(await treeChecksum(dir)).not.toBe(first);
    await runCliSuccess(["rollback", "guide"], offline);
    expect(await treeChecksum(dir)).toBe(first);
  });
});
