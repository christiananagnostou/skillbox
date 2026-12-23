import path from "node:path";
import { describe, it, expect } from "vitest";
import { runCli, runCliSuccess } from "../helpers/cli.js";
import { TEST_URLS } from "../helpers/fixtures.js";
import { testEnv } from "../setup.js";

const repo = "vercel-labs/agent-skills";

describe("add", () => {
  it("lists repository skills without installing", async () => {
    const result = await runCliSuccess(["add", repo, "--list"]);
    expect(result.stdout).toContain("web-design-guidelines");
    expect(result.stdout).toContain("react-best-practices");
    expect(await testEnv.fileExists(path.join(testEnv.skillsDir, "web-design-guidelines"))).toBe(
      false
    );
  });

  it("installs just the selected skill and reports progress", async () => {
    const result = await runCliSuccess([
      "add",
      repo,
      "--skill",
      "web-design-guidelines",
      "--global",
    ]);
    expect(result.stdout).toMatch(/Adding 1 skill from/);
    expect(result.stdout).toMatch(/✓\s+web-design-guidelines/);
    expect(
      await testEnv.isSymlink(path.join(testEnv.agentSkillsDir, "web-design-guidelines"))
    ).toBe(true);
    expect(await testEnv.fileExists(path.join(testEnv.skillsDir, "react-best-practices"))).toBe(
      false
    );
  });

  it("installs a URL under a custom name and prints a summary", async () => {
    const result = await runCliSuccess(["add", TEST_URLS.validSkillWithPath, "--name", "custom"]);
    expect(result.stdout).toMatch(/✓\s+custom/);
    expect(result.stdout).toContain("Added skill from");
    expect(await testEnv.isSymlink(path.join(testEnv.agentSkillsDir, "custom"))).toBe(true);
  });

  it.each(["opencode", "cursor", "amp"])("only writes to the requested %s agent", async (agent) => {
    const result = await runCliSuccess([
      "add",
      TEST_URLS.validSkill,
      "--name",
      agent,
      "--agents",
      agent,
      "--json",
    ]);
    expect(result.json).toMatchObject({
      ok: true,
      command: "add",
      data: { scope: "user", source: { type: "url" }, installs: [{ agent, scope: "user" }] },
    });
    expect(await testEnv.fileExists(path.join(testEnv.agentSkillsDir, agent))).toBe(false);
  });

  it("uses the declared name at the repository root for listing, selection and install", async () => {
    const list = await runCliSuccess(["add", "demo/bundle", "--list", "--json"]);
    expect(list.json).toMatchObject({ data: { skills: ["named-skill"] } });
    const added = await runCliSuccess(["add", "demo/bundle", "--skill", "named-skill", "--json"]);
    expect(added.json).toMatchObject({
      ok: true,
      command: "add",
      data: { installed: ["named-skill"] },
    });
    expect(
      await testEnv.fileExists(
        path.join(testEnv.agentSkillsDir, "named-skill", "references", "example.txt")
      )
    ).toBe(true);
    await runCliSuccess(["show", "named-skill"]);
  });

  it("uses the repository name as a fallback and honors an explicit alias", async () => {
    const added = await runCliSuccess(["add", "demo/fallback", "--json"]);
    expect(added.json).toMatchObject({ data: { installed: ["fallback"] } });
    const custom = await runCliSuccess(["add", "demo/bundle", "--name", "my-alias", "--json"]);
    expect(custom.json).toMatchObject({ data: { installed: ["my-alias"] } });
  });

  it("returns one error with partial results on a failed repository install", async () => {
    const result = await runCli(["add", "demo/partial", "--all", "--json"]);
    expect(result.exitCode).toBe(1);
    expect(result.json).toMatchObject({
      ok: false,
      command: "add",
      error: { message: expect.any(String) },
      data: { installed: ["first"], failed: [{ name: "second" }] },
    });
    expect(await testEnv.isSymlink(path.join(testEnv.agentSkillsDir, "first"))).toBe(true);
  });

  it.each([
    [],
    [TEST_URLS.validSkill, "--agents", "claude,typo"],
    [repo, "--name", "ambiguous"],
    [TEST_URLS.invalidUrl],
  ])("fails with structured errors for invalid arguments or fetch errors %#", async (...args) => {
    const result = await runCli(["add", ...args, "--json"]);
    expect(result.exitCode).toBe(1);
    expect(result.json).toMatchObject({
      ok: false,
      command: "add",
      error: { message: expect.any(String) },
    });
  });
});
