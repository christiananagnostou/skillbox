import fs from "node:fs/promises";
import path from "node:path";
import { stripVTControlCharacters } from "node:util";
import { describe, expect, it } from "vitest";

import { treeChecksum } from "../../src/lib/managed-files.js";
import { runCliFailure, runCliSuccess } from "../helpers/cli.js";
import { testEnv } from "../setup.js";

const add = ["add", "demo/tools", "--skill", "tool"];
const changed = { env: { SKILLBOX_TEST_FILES: "changed" } };
const first = "a".repeat(40);
const next = "c".repeat(40);
const url =
  "https://raw.githubusercontent.com/vercel-labs/agent-skills/main/skills/web-design-guidelines/SKILL.md";

describe("review before installation", () => {
  it("uses detected agents without writing any first-run state", async () => {
    const home = testEnv.projectDir;
    const agent = path.join(home, ".claude", "skills");
    await fs.mkdir(agent, { recursive: true });
    const result = await runCliSuccess([...add, "--dry-run", "--json"], {
      env: { HOME: home, USERPROFILE: home },
    });
    expect(result.json).toMatchObject({
      ok: true,
      command: "add",
      data: {
        dryRun: true,
        plans: [
          {
            name: "tool",
            action: "install",
            source: { revision: first, ref: "main" },
            files: ["SKILL.md", "references/old.txt", "scripts/tool"],
            scripts: ["scripts/tool"],
            targets: [{ agent: "claude" }],
          },
        ],
      },
    });
    expect(await testEnv.fileExists(path.join(home, ".config"))).toBe(false);
    expect(await fs.readdir(agent)).toEqual([]);
  });
  it("preserves project registration and surfaces target conflicts", async () => {
    await runCliSuccess(["config", "set", "--default-scope", "project"]);
    const opts = { cwd: testEnv.projectDir };
    const before = await treeChecksum(testEnv.configDir);
    const projectBefore = await treeChecksum(testEnv.projectDir);
    const args = [...add, "--dry-run", "--agents", "codex"];
    const { stdout } = await runCliSuccess(args, opts);
    expect(stdout).toContain(path.join(testEnv.projectDir, ".agents/skills/tool"));
    expect(await treeChecksum(testEnv.projectDir)).toBe(projectBefore);
    await fs.mkdir(path.join(testEnv.projectDir, ".agents/skills/tool"), { recursive: true });
    await runCliFailure(args, opts);
    expect(await treeChecksum(testEnv.configDir)).toBe(before);
  });
  it("previews direct URLs without writing and rejects a revision on URLs", async () => {
    const args = ["add", url, "--dry-run", "--json"];
    const before = await treeChecksum(testEnv.configDir);
    expect((await runCliSuccess(args)).json).toMatchObject({
      data: { plans: [{ source: { url }, files: ["SKILL.md"] }] },
    });
    await runCliFailure([...args, "--revision", first]);
    expect(await treeChecksum(testEnv.configDir)).toBe(before);
  });
  it("lists the installed files for an additional target even if main moved", async () => {
    await runCliSuccess([...add, "--revision", first], {
      env: { SKILLBOX_TEST_BRANCH_MOVED: "1" },
    });
    const plan = await runCliSuccess(
      [...add, "--agents", "cursor", "--dry-run", "--json"],
      changed
    );
    expect(plan.json).toMatchObject({
      data: {
        plans: [
          {
            action: "link",
            source: { revision: first },
            files: expect.arrayContaining(["references/old.txt"]),
          },
        ],
      },
    });
    await runCliFailure([...add, "--revision", next], changed);
  });
});

describe("review updates", () => {
  it("highlights the changelog example only in color output and leaves JSON plain", async () => {
    await runCliSuccess(["add", "demo/changelog"]);
    const args = ["update", "changelog", "--diff"];
    const plain = await runCliSuccess(args, changed);
    const color = { env: { ...changed.env, FORCE_COLOR: "1" } };
    const highlighted = await runCliSuccess(args, color);
    const json = await runCliSuccess([...args, "--json"], color);
    expect(plain.stdout).not.toContain("\x1b");
    expect(plain.stdout).toContain("1 would update. No changes made.");
    expect(highlighted.stdout).toContain("\x1b[31m-git log --oneline");
    expect(highlighted.stdout).toContain("\x1b[32m+git log --oneline --no-merges");
    expect(highlighted.stdout).toContain("\x1b[36m@@");
    expect(stripVTControlCharacters(highlighted.stdout)).toBe(plain.stdout);
    expect(json.json).toMatchObject({
      data: {
        dryRun: true,
        results: [
          { diff: expect.stringContaining("-git log --oneline\n+git log --oneline --no-merges") },
        ],
      },
    });
    expect(json.stdout).not.toContain("\\u001b");
    expect(json.stderr).toBe("");
  });

  it("previews text, binary and removed files then applies the reviewed commit after a branch move", async () => {
    await runCliSuccess(add);
    const before = await treeChecksum(testEnv.configDir);
    const args = ["update", "tool", "--diff"];
    const { stdout } = await runCliSuccess(args, changed);
    for (const line of [
      next,
      "--- a/scripts/tool",
      "-first",
      "+second",
      "Binary file",
      "-old",
      "No changes made",
    ])
      expect(stdout).toContain(line);
    expect((await runCliSuccess([...args, "--json"], changed)).json).toMatchObject({
      data: {
        dryRun: true,
        updated: 0,
        results: [{ revision: next, diff: expect.stringContaining("+second") }],
      },
    });
    await runCliFailure(["update", "tool", "--revision", "main"]);
    await runCliFailure(["update", "--all", "--diff"]);
    await runCliFailure(["update", "--all", "--revision", first]);
    expect(await treeChecksum(testEnv.configDir)).toBe(before);
    await runCliSuccess(["update", "tool", "--revision", next], {
      env: { ...changed.env, SKILLBOX_TEST_BRANCH_MOVED: "1" },
    });
    expect((await runCliSuccess(["show", "tool", "--json"])).json).toMatchObject({
      data: { source: { ref: "main", revision: next } },
    });
    expect((await runCliSuccess(["status", "--json"])).json).toMatchObject({
      data: { outdated: 1 },
    });
  });
  it("keeps permanent pins and reports executable changes", async () => {
    await runCliSuccess(["add", "https://github.com/demo/tools/tree/" + first + "/skills/tool"]);
    await runCliFailure(["update", "tool", "--revision", next], changed);
    await runCliSuccess(["add", "demo/mode"]);
    const { stdout } = await runCliSuccess(["update", "mode", "--diff"], {
      env: { SKILLBOX_TEST_FILES: "mode" },
    });
    expect(stdout).toContain("became executable");
  });
  it("reports missing installs and protects modified copies", async () => {
    await runCliSuccess([...add, "--agents", "claude"]);
    await runCliSuccess(["config", "set", "--install-mode", "copy"]);
    await runCliSuccess([...add, "--agents", "cursor"]);
    expect((await runCliSuccess(["status"])).stdout).not.toContain("tool");
    await fs.unlink(path.join(testEnv.agentSkillsDir, "tool"));
    const file = path.join(testEnv.testRoot, ".cursor/skills/tool/scripts/tool");
    await fs.writeFile(file, "local");
    const result = await runCliSuccess(["status", "--json"]);
    expect(result.json).toMatchObject({
      data: {
        upToDate: 0,
        withInstallIssues: 1,
        skills: [{ installIssues: [{ state: "missing" }, { state: "modified" }] }],
      },
    });
    await runCliFailure(["update", "tool"], changed);
    expect(await fs.readFile(file, "utf8")).toBe("local");
  });
});
