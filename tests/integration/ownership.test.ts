import fs from "node:fs/promises";
import path from "node:path";
import { describe, expect, it } from "vitest";
import type { SkillIndex } from "../../src/lib/types.js";
import { runCliFailure, runCliSuccess } from "../helpers/cli.js";
import { TEST_URLS, VALID_SKILL_MARKDOWN } from "../helpers/fixtures.js";
import { testEnv } from "../setup.js";

const name = "test-skill";
const add = ["add", TEST_URLS.validSkill, "--name", name];
const revised = { env: { SKILLBOX_TEST_REVISION: "2" } };
const indexPath = () => path.join(testEnv.configDir, "index.json");
const readIndex = () => testEnv.readJson<SkillIndex>(indexPath());
const canonical = () => path.join(testEnv.skillsDir, name);
const target = () => path.join(testEnv.agentSkillsDir, name);
const readSkill = (dir: string) => fs.readFile(path.join(dir, "SKILL.md"), "utf8");

describe("install ownership", () => {
  it.each(["symlink", "copy"])("does not claim an existing folder in %s mode", async (mode) => {
    await runCliSuccess(["config", "set", "--install-mode", mode]);
    await testEnv.createUntrackedSkill(name, VALID_SKILL_MARKDOWN);
    const result = await runCliFailure([...add, "--json"]);
    expect(result.json).toMatchObject({
      ok: false,
      command: "add",
      error: { message: expect.any(String) },
    });
    expect((await readIndex()).skills).toEqual([]);
    expect(await testEnv.fileExists(canonical())).toBe(false);
    await runCliFailure(["remove", name]);
    expect(await readSkill(target())).toBe(VALID_SKILL_MARKDOWN);
  });

  it.each(["disable", "remove"])(
    "checks every target before %s for legacy entries",
    async (command) => {
      await testEnv.installLocalSkill(name, VALID_SKILL_MARKDOWN);
      const other = path.join(testEnv.testRoot, ".cursor", "skills", name);
      await fs.mkdir(other, { recursive: true });
      await fs.writeFile(path.join(other, "mine"), "keep me");
      const index = await readIndex();
      index.skills[0].installs?.push({ scope: "user", agent: "cursor", path: other });
      await fs.writeFile(indexPath(), JSON.stringify(index));
      await runCliFailure([command, name]);
      expect(await fs.readFile(path.join(other, "mine"), "utf8")).toBe("keep me");
      expect(await testEnv.isSymlink(target())).toBe(true);
      expect(await readIndex()).toEqual(index);
    }
  );

  it("preserves a foreign link and refuses a mismatched path even if it links to the store", async () => {
    await runCliSuccess(add);
    await fs.unlink(target());
    await fs.symlink(testEnv.projectDir, target());
    await runCliFailure(["disable", name]);
    expect(await fs.readlink(target())).toBe(testEnv.projectDir);
    const extra = path.join(testEnv.projectDir, name);
    await fs.symlink(canonical(), extra);
    const index = await readIndex();
    index.skills[0].installs = [{ scope: "user", agent: "claude", path: extra }];
    await fs.writeFile(indexPath(), JSON.stringify(index));
    await runCliFailure(["remove", name]);
    expect(await fs.readlink(extra)).toBe(canonical());
    expect(await readIndex()).toEqual(index);
  });

  it("cleans up a verified old Claude compatibility link without recreating it", async () => {
    await runCliSuccess([...add, "--agents", "opencode"]);
    const index = await readIndex();
    await fs.symlink(canonical(), target());
    index.skills[0].installs?.push({ scope: "user", agent: "opencode", path: target() });
    await fs.writeFile(indexPath(), JSON.stringify(index));
    await runCliSuccess(["disable", name]);
    expect(await testEnv.isSymlink(target())).toBe(false);
    await runCliSuccess(["enable", name]);
    const opencode = path.join(testEnv.testRoot, ".config", "opencode", "skills", name);
    expect(await testEnv.isSymlink(opencode)).toBe(true);
    expect(await testEnv.isSymlink(target())).toBe(false);
    expect((await readIndex()).skills[0].installs).toHaveLength(1);
    await runCliSuccess(["remove", name]);
  });

  it("rejects unregistered project entries before creating a target", async () => {
    await runCliSuccess(add);
    await runCliSuccess(["disable", name]);
    const index = await readIndex();
    const projectRoot = testEnv.projectDir;
    const dest = path.join(projectRoot, ".claude", "skills", name);
    index.skills[0].installs = [{ agent: "claude", scope: "project", projectRoot, path: dest }];
    await fs.writeFile(indexPath(), JSON.stringify(index));
    await runCliFailure(["enable", name]);
    expect(await fs.readdir(projectRoot)).toEqual([]);
    expect(await readIndex()).toEqual(index);
  });

  it("refuses to overwrite a different source or a modified canonical tree", async () => {
    await runCliSuccess(add);
    await runCliFailure(["add", TEST_URLS.validSkillWithPath, "--name", name]);
    const original = await readSkill(canonical());
    await fs.writeFile(path.join(canonical(), "private.txt"), "mine");
    await runCliFailure(["update", name], revised);
    await runCliFailure(["remove", name]);
    expect(await readSkill(canonical())).toBe(original);
    expect(await fs.readFile(path.join(canonical(), "private.txt"), "utf8")).toBe("mine");
  });

  it.each(["update", "remove"])(
    "backs up unverified legacy supporting files before %s",
    async (command) => {
      await runCliSuccess(["add", "demo/bundle", "--name", "root"]);
      const index = await readIndex();
      delete index.skills[0].treeChecksum;
      await fs.writeFile(indexPath(), JSON.stringify(index));
      const file = path.join("references", "example.txt");
      await fs.writeFile(path.join(testEnv.skillsDir, "root", file), "my notes");
      const result = await runCliSuccess([command, "root", "--json"]);
      const { data } = result.json as { data: { backup: string; results: { backup: string }[] } };
      const backup = command === "update" ? data.results[0].backup : data.backup;
      expect(await fs.readFile(path.join(backup, file), "utf8")).toBe("my notes");
      if (command === "update") {
        expect((await readIndex()).skills[0]).toMatchObject({
          name: "root",
          source: { type: "git", repo: "demo/bundle" },
        });
        await runCliSuccess(["disable", "root"]);
        await runCliSuccess(["enable", "root"]);
      }
    }
  );

  it("preserves disabled state on update or a failed restore", async () => {
    await runCliSuccess(add);
    await runCliSuccess(["disable", name]);
    const result = await runCliSuccess(["update", name, "--json"], revised);
    expect(result.json).toMatchObject({ data: { skipped: 1, updated: 0 } });
    expect(await testEnv.isSymlink(target())).toBe(false);
    await testEnv.createUntrackedSkill(name, VALID_SKILL_MARKDOWN);
    await runCliFailure(["enable", name]);
    expect((await readIndex()).skills[0].disabled).toBe(true);
    expect(await readSkill(target())).toBe(VALID_SKILL_MARKDOWN);
  });

  it("removes clean managed copies and refuses changed copies", async () => {
    await runCliSuccess(["config", "set", "--install-mode", "copy"]);
    await runCliSuccess(["add", "demo/bundle", "--name", name]);
    expect(await testEnv.isSymlink(target())).toBe(false);
    expect(await fs.readFile(path.join(target(), "references", "example.txt"), "utf8")).toBe(
      "Example"
    );
    await runCliSuccess(["disable", name]);
    expect(await testEnv.fileExists(target())).toBe(false);
    await runCliSuccess(["enable", name]);
    await runCliSuccess(["update", name], revised);
    expect(await readSkill(target())).toContain("Updated");
    const extra = path.join(target(), "notes.txt");
    await fs.writeFile(extra, "keep me");
    await runCliFailure(["remove", name]);
    await runCliFailure(["update", name]);
    expect(await fs.readFile(extra, "utf8")).toBe("keep me");
    expect(await readSkill(canonical())).toContain("Updated");
    await fs.unlink(extra);
    await runCliSuccess(["remove", name]);
    expect(await testEnv.fileExists(target())).toBe(false);
  });

  it("leaves an imported original untouched", async () => {
    await testEnv.createUntrackedSkill(name, VALID_SKILL_MARKDOWN);
    await runCliSuccess(["import", "--global"]);
    expect((await runCliSuccess(["list"])).stdout).toContain("claude [external]");
    expect((await runCliSuccess(["show", name])).stdout).toContain("claude [external]");
    await runCliFailure(["disable", name]);
    const result = await runCliSuccess(["remove", name, "--json"]);
    expect(result.json).toMatchObject({ data: { removed: [], preserved: [{ path: target() }] } });
    expect(await readSkill(target())).toBe(VALID_SKILL_MARKDOWN);
  });

  it("identifies legacy shared folders without changing the recorded owner", async () => {
    const dir = await testEnv.createProjectSkill(name, VALID_SKILL_MARKDOWN);
    await runCliSuccess(["project", "add", testEnv.projectDir]);
    const index = await readIndex();
    index.skills[0].installs = [
      { agent: "claude", scope: "project", projectRoot: testEnv.projectDir, path: dir },
    ];
    await fs.writeFile(indexPath(), JSON.stringify(index));
    expect((await runCliSuccess(["list"])).stdout).toContain("skills/ [legacy]");
    expect((await runCliSuccess(["show", name])).stdout).toContain("skills/ [legacy]");
    expect(await readIndex()).toEqual(index);
  });

  it("preserves discovered project originals during sync and removal", async () => {
    const dir = await testEnv.createProjectSkill(name, VALID_SKILL_MARKDOWN);
    await runCliSuccess(["project", "add", testEnv.projectDir]);
    await fs.writeFile(path.join(dir, "SKILL.md"), "personal edits");
    await runCliSuccess(["project", "sync", testEnv.projectDir]);
    await runCliSuccess(["remove", name]);
    expect(await readSkill(dir)).toBe("personal edits");
  });

  it("refuses a symlinked canonical directory before writing", async () => {
    await fs.symlink(testEnv.projectDir, canonical());
    await runCliFailure(add);
    expect(await fs.readdir(testEnv.projectDir)).toEqual([]);
    expect((await readIndex()).skills).toEqual([]);
  });

  it("does not install through a symlinked parent directory", async () => {
    await fs.symlink(testEnv.projectDir, path.join(testEnv.testRoot, ".agents"));
    await runCliFailure([...add, "--agents", "codex"]);
    expect(await fs.readdir(testEnv.projectDir)).toEqual([]);
  });

  it("handles multiple project targets and a project root alias", async () => {
    const root = testEnv.projectDir;
    const alias = path.join(testEnv.testRoot, "alias");
    await fs.symlink(root, alias);
    await runCliSuccess([
      "project",
      "add",
      alias,
      "--agent-path",
      "opencode=one",
      "--agent-path",
      "opencode=two",
    ]);
    await runCliSuccess(["config", "set", "--default-scope", "project"]);
    await runCliSuccess([...add, "--agents", "opencode"], { cwd: root });
    expect((await readIndex()).skills[0].installs).toHaveLength(2);
    await runCliSuccess(["update", name, "--project", alias], revised);
    for (const base of ["one", "two"]) {
      expect(await readSkill(path.join(root, base, name))).toContain("Updated");
    }
    await runCliSuccess(["remove", name, "--project", alias]);
    for (const base of ["one", "two"])
      expect(await testEnv.isSymlink(path.join(root, base, name))).toBe(false);
    expect(await testEnv.fileExists(canonical())).toBe(true);
  });

  it("refuses a redirected index before changing any installs", async () => {
    await runCliSuccess(add);
    const original = await readIndex();
    const moved = path.join(testEnv.projectDir, "saved-index.json");
    await fs.rename(indexPath(), moved);
    await fs.symlink(moved, indexPath());
    try {
      await runCliFailure(["remove", name]);
      expect(await testEnv.isSymlink(target())).toBe(true);
      expect(await testEnv.readJson(moved)).toEqual(original);
    } finally {
      await fs.unlink(indexPath());
      await fs.rename(moved, indexPath());
    }
  });

  it("rejects invalid overrides and agent names", async () => {
    for (const override of ["claude=../outside", "unknown=dir", "claude="]) {
      await runCliFailure(["project", "add", testEnv.projectDir, "--agent-path", override]);
    }
    await runCliFailure(["config", "set", "--add-agent", "bad"]);
  });
});
