import fs from "node:fs/promises";
import path from "node:path";
import { describe, expect, it } from "vitest";

import { treeChecksum } from "../../src/lib/managed-files.js";
import { runCliFailure, runCliSuccess } from "../helpers/cli.js";
import { testEnv } from "../setup.js";

const tool = ["add", "demo/tools", "--skill", "tool"];
const filesChanged = { env: { SKILLBOX_TEST_FILES: "changed" } };
const changes = {
  added: ["assets/new.bin"],
  modified: ["scripts/tool"],
  removed: ["references/old.txt"],
};

describe("explicit selection", () => {
  it("installs a nested skill only when selected and keeps it out of parent updates", async () => {
    await runCliSuccess(["add", "demo/nested", "--skill", "parent"]);
    const parent = path.join(testEnv.skillsDir, "parent");
    expect((await fs.readdir(parent)).sort()).toEqual(["SKILL.md", "references", "skill.json"]);
    const preview = await runCliSuccess(["update", "parent", "--dry-run", "--json"]);
    expect(preview.json).toMatchObject({ data: { unchanged: 1 } });
    await runCliSuccess(["add", "https://github.com/demo/nested/tree/main/skills/child"]);
    const script = path.join(testEnv.skillsDir, "child", "scripts", "run");
    expect(await fs.readFile(script, "utf8")).toBe("child only");
  });

  it("refuses implicit bulk installs and accepts an explicit selection", async () => {
    const failed = await runCliFailure(["add", "demo/tools", "--json"]);
    expect(failed.json).toMatchObject({
      ok: false,
      command: "add",
      error: { message: expect.stringContaining("--all") },
      data: { skills: ["other", "tool"] },
    });
    expect(await fs.readdir(testEnv.skillsDir)).toEqual([]);
    const installed = await runCliSuccess(["add", "demo/tools", "--all", "--json"]);
    expect(installed.json).toMatchObject({
      data: { installed: expect.arrayContaining(["tool", "other"]) },
    });
  });

  it.each([
    ["add", "demo/tools", "--skill", "other", "--all"],
    ["add", "demo/tools", "--list", "--all"],
    ["add", "demo/tools", "--list", "--skill", "tool"],
    ["update"],
    ["update", "--dry-run"],
    ["update", "--project", "."],
    ["update", "tool", "--all"],
    ["update", ""],
  ])("rejects ambiguous arguments for %s %#", async (...args) => {
    await runCliSuccess(tool);
    const before = await treeChecksum(testEnv.configDir);
    const result = await runCliFailure([...args, "--json"], filesChanged);
    expect(result.json).toMatchObject({
      ok: false,
      command: args[0],
      error: { message: expect.stringContaining("--all") },
    });
    expect(await treeChecksum(testEnv.configDir)).toBe(before);
  });

  it("keeps removed commands out of help and preserves JSON errors", async () => {
    const help = await runCliSuccess(["--help"]);
    expect(help.stdout).not.toMatch(/^\s+(agent|convert|meta)\b/m);
    for (const command of ["agent", "convert"]) {
      const result = await runCliFailure([command, "--json"]);
      expect(result.json).toMatchObject({
        ok: false,
        command,
        error: { message: expect.any(String) },
      });
    }
  });
});

describe("file previews", () => {
  it("detects supporting files with unchanged Markdown, then applies exactly those files once", async () => {
    await runCliSuccess(tool);
    const checked = await runCliSuccess(["status", "--json"], filesChanged);
    expect(checked.json).toMatchObject({ data: { outdated: 1, skills: [{ changes }] } });
    const before = await treeChecksum(testEnv.configDir);
    const link = path.join(testEnv.agentSkillsDir, "tool");
    const preview = await runCliSuccess(["update", "tool", "--dry-run", "--json"], filesChanged);
    expect(preview.json).toMatchObject({
      ok: true,
      command: "update",
      data: {
        dryRun: true,
        updated: 0,
        wouldUpdate: 1,
        results: [
          {
            status: "would-update",
            changes,
            location: "demo/tools@main/skills/tool",
            targets: [{ agent: "claude", path: link }],
          },
        ],
      },
    });
    const human = await runCliSuccess(["update", "--all", "--dry-run"], filesChanged);
    expect(human.stdout).toMatch(/removed +references\/old.txt/);
    expect(human.stdout).toContain("No changes made");
    expect(human.stdout).not.toContain("other/private");
    expect(await treeChecksum(testEnv.configDir)).toBe(before);
    expect(await fs.readFile(path.join(link, "scripts/tool"), "utf8")).toBe("first");

    const applied = await runCliSuccess(["update", "tool", "--json"], filesChanged);
    expect(applied.json).toMatchObject({
      data: { updated: 1, results: [{ status: "updated", changes }] },
    });
    expect(await fs.readFile(path.join(link, "scripts/tool"), "utf8")).toBe("second");
    expect(await fs.readFile(path.join(link, "assets/new.bin"))).toEqual(Buffer.from([0, 255]));
    expect(await testEnv.fileExists(path.join(link, "references/old.txt"))).toBe(false);
    const index = path.join(testEnv.configDir, "index.json");
    const after = await treeChecksum(testEnv.configDir);
    const stat = await fs.stat(index);
    const again = await runCliSuccess(["update", "--all", "--json"], filesChanged);
    expect(again.json).toMatchObject({ data: { unchanged: 1, updated: 0 } });
    expect(await treeChecksum(testEnv.configDir)).toBe(after);
    expect((await fs.stat(index)).mtimeMs).toBe(stat.mtimeMs);
  });

  it("reports changes to executable permissions", async () => {
    await runCliSuccess(["add", "demo/mode"]);
    const options = { env: { SKILLBOX_TEST_FILES: "mode" } };
    const before = await runCliSuccess(["status", "--json"], options);
    expect(before.json).toMatchObject({
      data: { outdated: 1, skills: [{ changes: { modified: ["scripts/tool"] } }] },
    });
    await runCliSuccess(["update", "mode"], options);
    const file = path.join(testEnv.skillsDir, "mode", "scripts/tool");
    expect((await fs.stat(file)).mode & 0o111).toBeTruthy();
    expect((await runCliSuccess(["status", "--json"], options)).json).toMatchObject({
      data: { outdated: 0 },
    });
  });

  it("leaves configuration, legacy files, backups and targets alone during a preview", async () => {
    await runCliSuccess(tool);
    await fs.unlink(path.join(testEnv.configDir, "config.json"));
    const index = path.join(testEnv.configDir, "index.json");
    const data = JSON.parse(await fs.readFile(index, "utf8"));
    delete data.skills[0].treeChecksum;
    await fs.writeFile(index, JSON.stringify(data));
    const before = await treeChecksum(testEnv.configDir);
    await runCliSuccess(["update", "tool", "--dry-run"], filesChanged);
    expect(await treeChecksum(testEnv.configDir)).toBe(before);
    expect(await testEnv.fileExists(path.join(testEnv.configDir, "backups"))).toBe(false);
  });

  it.each(["SKILLBOX_TEST_MOVED", "SKILLBOX_TEST_TRUNCATED", "SKILLBOX_TEST_MISSING_FILE"])(
    "preserves the installed skill on %s",
    async (key) => {
      await runCliSuccess(tool);
      const before = await treeChecksum(testEnv.configDir);
      const result = await runCliFailure(["update", "tool", "--json"], {
        env: { ...filesChanged.env, [key]: "scripts/tool" },
      });
      expect(result.json).toMatchObject({ ok: false, data: { updated: 0, failed: 1 } });
      expect(await treeChecksum(testEnv.configDir)).toBe(before);
    }
  );

  it("includes other shared links but excludes out-of-scope copies until a later sync", async () => {
    await runCliSuccess([...tool, "--agents", "claude"]);
    await runCliSuccess(["config", "set", "--install-mode", "copy"]);
    await runCliSuccess([...tool, "--agents", "cursor"]);
    await runCliSuccess(["config", "set", "--default-scope", "project"]);
    await runCliSuccess([...tool, "--agents", "codex"], { cwd: testEnv.projectDir });
    const scoped = ["update", "tool", "--project", testEnv.projectDir, "--json"];
    const preview = await runCliSuccess([...scoped, "--dry-run"], filesChanged);
    expect(preview.json).toMatchObject({
      data: {
        results: [
          { targets: [{ agent: "codex", projectRoot: testEnv.projectDir }, { agent: "claude" }] },
        ],
      },
    });
    await runCliSuccess(scoped, filesChanged);
    const read = (base: string, agent: string) =>
      fs.readFile(path.join(base, agent, "skills/tool/scripts/tool"), "utf8");
    expect(await read(testEnv.testRoot, ".claude")).toBe("second");
    expect(await read(testEnv.projectDir, ".agents")).toBe("second");
    expect(await read(testEnv.testRoot, ".cursor")).toBe("first");
    const sync = await runCliSuccess(["update", "tool", "--dry-run", "--json"], filesChanged);
    expect(sync.json).toMatchObject({
      data: { wouldUpdate: 1, results: [{ targets: [{ agent: "cursor" }] }] },
    });
    await runCliSuccess(["update", "tool"], filesChanged);
    expect(await read(testEnv.testRoot, ".cursor")).toBe("second");
  });
});
