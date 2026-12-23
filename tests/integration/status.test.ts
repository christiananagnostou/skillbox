import fs from "node:fs/promises";
import path from "node:path";
import type { SkillIndex } from "../../src/lib/types.js";
import { describe, it, expect, beforeEach } from "vitest";
import { runCli, runCliJson, runCliSuccess, assertJsonResponse } from "../helpers/cli.js";
import { VALID_SKILL_MARKDOWN } from "../helpers/fixtures.js";
import { testEnv } from "../setup.js";

describe("status command", () => {
  describe("with no skills", () => {
    it("shows empty status", async () => {
      const result = await runCli(["status"]);

      expect(result.exitCode).toBe(0);
      expect(result.stdout).toContain("Skill Status");
    });

    it("returns empty data with --json", async () => {
      const { result, data } = await runCliJson<{
        ok: boolean;
        command: string;
        data: {
          total: number;
          outdated: number;
          upToDate: number;
          trackable: number;
          skills: unknown[];
        };
      }>(["status"]);

      expect(result.exitCode).toBe(0);
      assertJsonResponse(result, { ok: true, command: "status" });
      expect(data?.data.total).toBe(0);
      expect(data?.data.skills).toEqual([]);
    });
  });

  describe("with local skills", () => {
    beforeEach(async () => {
      await testEnv.installLocalSkill("local-status-skill", VALID_SKILL_MARKDOWN, {
        description: "A local skill for status testing",
      });
    });

    it("summarizes local skills without printing healthy rows", async () => {
      const result = await runCli(["status"]);

      expect(result.exitCode).toBe(0);
      expect(result.stdout).toContain("1 local");
      expect(result.stdout).not.toContain("local-status-skill");
    });

    it("returns skill status with --json", async () => {
      const { result, data } = await runCliJson<{
        data: {
          total: number;
          skills: Array<{
            name: string;
            source: string;
            trackable: boolean;
          }>;
        };
      }>(["status"]);

      expect(result.exitCode).toBe(0);
      expect(data?.data.total).toBe(1);

      const skill = data?.data.skills[0];
      expect(skill?.name).toBe("local-status-skill");
      expect(skill?.source).toBe("local");
      expect(skill?.trackable).toBe(false); // Local skills are not trackable
    });

    it("groups by source type", async () => {
      const { data } = await runCliJson<{
        data: {
          bySource: Array<{
            source: string;
            skills: unknown[];
            trackable: boolean;
          }>;
        };
      }>(["status"]);

      const localGroup = data?.data.bySource.find((g) => g.source === "local");
      expect(localGroup).toBeDefined();
      expect(localGroup?.trackable).toBe(false);
    });
  });
});

describe("Git status and updates", () => {
  it("labels disabled skills without suggesting an update the CLI would skip", async () => {
    await runCliSuccess(["add", "demo/bundle"]);
    await runCliSuccess(["disable", "named-skill"]);
    const { stdout } = await runCliSuccess(["status"], { env: { SKILLBOX_TEST_REVISION: "2" } });
    expect(stdout).toContain("named-skill [disabled] (outdated)");
    expect(stdout).not.toContain("skillbox update");
  });

  it("explains check coverage and suggests reviewing an individual update", async () => {
    await runCliSuccess(["add", "demo/bundle"]);
    const { stdout } = await runCliSuccess(["status"], { env: { SKILLBOX_TEST_REVISION: "2" } });
    expect(stdout).toContain("skillbox update <name> --dry-run");
    expect(stdout).not.toContain("'skillbox update'");
    const { json } = await runCliSuccess(["show", "named-skill", "--json"]);
    expect(json).toMatchObject({ data: { content: expect.not.stringContaining("Updated") } });
  });

  it("compares the stored revision with upstream markdown and preserves aliases and tags", async () => {
    const revision = { env: { SKILLBOX_TEST_REVISION: "2" } };
    await runCliSuccess(["add", "demo/bundle", "--name", "alias"]);
    await runCliSuccess(["meta", "set", "alias", "--tag", "keep"]);
    const initial = await runCliSuccess(["status", "--json"]);
    expect(initial.json).toMatchObject({ data: { outdated: 0, upToDate: 1 } });
    const stale = await runCliSuccess(["status", "--json"], revision);
    expect(stale.json).toMatchObject({
      data: {
        outdated: 1,
        upToDate: 0,
        skills: [{ name: "alias", source: "git", outdated: true }],
      },
    });
    await runCliSuccess(["update", "alias"], revision);
    const fresh = await runCliSuccess(["status", "--json"], revision);
    expect(fresh.json).toMatchObject({ data: { upToDate: 1, outdated: 0 } });
    const metadata = await testEnv.readJson(path.join(testEnv.skillsDir, "alias", "skill.json"));
    expect(metadata).toMatchObject({
      name: "alias",
      tags: ["keep"],
      source: { repo: "demo/bundle" },
    });
  });

  it("returns partial results and does not set lastChecked on errors", async () => {
    await runCliSuccess(["add", "demo/bundle"]);
    await testEnv.addSkillToIndex({
      name: "unavailable",
      source: { type: "git", repo: "missing/repo" },
    });
    const failed = await runCli(["status", "--json"]);
    expect(failed.exitCode).toBe(1);
    expect(failed.json).toMatchObject({
      ok: false,
      command: "status",
      error: { message: expect.any(String) },
      data: { upToDate: 1, outdated: 0, failed: 1 },
    });
    const { skills } = await testEnv.readJson<SkillIndex>(
      path.join(testEnv.configDir, "index.json")
    );
    expect(skills.find((s) => s.name === "unavailable")?.lastChecked).toBeUndefined();
    expect(skills.find((s) => s.name === "named-skill")?.lastChecked).toBeTruthy();
  });

  it("preserves the current skill if a supporting file fails to download", async () => {
    await runCliSuccess(["add", "demo/bundle"]);
    const file = path.join(testEnv.skillsDir, "named-skill", "SKILL.md");
    const previous = await fs.readFile(file);
    const result = await runCli(["update", "--all", "--json"], {
      env: { SKILLBOX_TEST_REVISION: "2", SKILLBOX_TEST_MISSING_FILE: "example.txt" },
    });
    expect(result.exitCode).toBe(1);
    expect(result.json).toMatchObject({
      ok: false,
      command: "update",
      error: { message: expect.any(String) },
      data: { failed: 1, updated: 0 },
    });
    expect(await fs.readFile(file)).toEqual(previous);
  });
});
