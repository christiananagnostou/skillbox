import fs from "node:fs/promises";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { runCliFailure, runCliSuccess } from "../helpers/cli.js";
import { TEST_URLS } from "../helpers/fixtures.js";
import { testEnv } from "../setup.js";

describe("CLI errors and first run", () => {
  it("keeps output concise until it finds agents and reports saved defaults once", async () => {
    const home = testEnv.projectDir;
    const options = { env: { HOME: home, USERPROFILE: home } };
    const list = async () => (await runCliSuccess(["list"], options)).stdout;
    expect(await list()).toBe("No skills installed.");
    expect(await list()).toBe("No skills installed.");
    await fs.mkdir(path.join(home, ".claude"));
    expect(await list()).toBe("Detected agents: claude\nNo skills installed.");
    expect(await list()).toBe("No skills installed.");
  });

  it("emits a single JSON value without a welcome banner", async () => {
    await fs.unlink(path.join(testEnv.configDir, "config.json"));
    const result = await runCliSuccess(["config", "get", "--json"]);
    expect(result.json).toMatchObject({
      ok: true,
      command: "config get",
      data: { defaultScope: "user", defaultAgents: ["claude"] },
    });
    expect(result.stderr).toBe("");
  });

  it("does not install to every agent if none was detected", async () => {
    await fs.unlink(path.join(testEnv.configDir, "config.json"));
    await fs.rename(
      path.dirname(testEnv.agentSkillsDir),
      path.join(testEnv.testRoot, "hidden-claude")
    );
    try {
      await runCliSuccess(["config", "set", "--install-mode", "copy", "--json"]);
      const result = await runCliFailure(["add", TEST_URLS.validSkill, "--json"]);
      expect(result.json).toMatchObject({
        ok: false,
        error: { message: expect.stringContaining("--agents") },
      });
      expect(await fs.readdir(testEnv.skillsDir)).toEqual([]);
    } finally {
      await fs.rename(
        path.join(testEnv.testRoot, "hidden-claude"),
        path.dirname(testEnv.agentSkillsDir)
      );
    }
  });

  it.each([
    ["project", "inspect"],
    ["config", "get", "--unknown"],
    ["meta", "set"],
  ])("formats parser errors for %s %s", async (...args) => {
    const result = await runCliFailure([...args, "--json"]);
    expect(result.json).toMatchObject({
      ok: false,
      command: args.slice(0, 2).join(" "),
      error: { message: expect.any(String) },
    });
    expect(result.stderr).toBe("");
  });

  it("handles a damaged index in JSON mode", async () => {
    await fs.writeFile(path.join(testEnv.configDir, "index.json"), "{");
    const result = await runCliFailure(["list", "--json"]);
    expect(result.json).toMatchObject({
      ok: false,
      command: "list",
      error: { message: expect.any(String) },
    });
    expect(result.stderr).toBe("");
  });

  it("reports human errors on stderr", async () => {
    const result = await runCliFailure(["remove", "missing"]);
    expect(result.stdout).toBe("");
    expect(result.stderr).toMatch(/not found/i);
  });
});
