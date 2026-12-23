import { describe, it, expect, vi, beforeEach } from "vitest";
import { hashContent } from "../../src/lib/skill-store.js";
import { createTreeLoader, gitBlobId } from "../../src/lib/repo-skills.js";

vi.mock("../../src/lib/skill-store.js", async (load) => ({
  ...(await load<typeof import("../../src/lib/skill-store.js")>()),
  verifySkill: async () => "verified",
}));

vi.mock("../../src/lib/fetcher.js", () => ({
  fetchText: vi.fn(),
  fetchResponse: vi.fn(),
}));

import { fetchText, fetchResponse } from "../../src/lib/fetcher.js";
import { checkSkillStatus } from "../../src/lib/status-check.js";

const fetchTextMock = vi.mocked(fetchText);

const REMOTE_MARKDOWN = `---
name: demo
description: remote skill
---

# Demo
`;

function mockGit(path: string): void {
  const sha = gitBlobId(Buffer.from(REMOTE_MARKDOWN));
  fetchTextMock.mockResolvedValue(
    JSON.stringify({
      sha: "a".repeat(40),
      tree: [{ path, sha, type: "blob", mode: "100644" }],
    })
  );
  vi.mocked(fetchResponse).mockImplementation(async () => new Response(REMOTE_MARKDOWN));
}

describe("checkSkillStatus", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("marks local skills as not trackable", async () => {
    const status = await checkSkillStatus({
      updatedAt: "2026-01-01",
      name: "local-one",
      source: { type: "local" },
      checksum: "abc",
    });

    expect(status).toMatchObject({
      name: "local-one",
      source: "local",
      trackable: false,
      outdated: false,
      localChecksum: "abc",
    });
    expect(status.remoteChecksum).toBeUndefined();
  });

  it("detects outdated url skills", async () => {
    fetchTextMock.mockResolvedValue(REMOTE_MARKDOWN);

    const status = await checkSkillStatus({
      updatedAt: "2026-01-01",
      name: "url-one",
      source: { type: "url", url: "https://example.com/SKILL.md" },
      checksum: "stale-checksum",
    });

    expect(fetchTextMock).toHaveBeenCalledWith("https://example.com/SKILL.md");
    expect(status.trackable).toBe(true);
    expect(status.outdated).toBe(true);
    expect(status.remoteChecksum).toBe(hashContent(REMOTE_MARKDOWN));
    expect(status.error).toBeUndefined();
  });

  it("detects up-to-date url skills", async () => {
    fetchTextMock.mockResolvedValue(REMOTE_MARKDOWN);
    const checksum = hashContent(REMOTE_MARKDOWN);

    const status = await checkSkillStatus({
      updatedAt: "2026-01-01",
      name: "url-two",
      source: { type: "url", url: "https://example.com/SKILL.md" },
      checksum,
    });

    expect(status.outdated).toBe(false);
    expect(status.remoteChecksum).toBe(checksum);
  });

  it("detects outdated git skills using the same SKILL.md path as update", async () => {
    mockGit("skills/git-one/SKILL.md");

    const status = await checkSkillStatus({
      updatedAt: "2026-01-01",
      name: "git-one",
      source: {
        type: "git",
        repo: "acme/skills",
        path: "skills/git-one",
        ref: "main",
      },
      checksum: "stale-checksum",
    });

    expect(fetchResponse).toHaveBeenCalledWith(
      "https://raw.githubusercontent.com/acme/skills/aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa/skills/git-one/SKILL.md"
    );
    expect(status).toMatchObject({
      name: "git-one",
      source: "git",
      trackable: true,
      outdated: true,
      localChecksum: "stale-checksum",
      remoteChecksum: hashContent(REMOTE_MARKDOWN),
    });
  });

  it("detects up-to-date git skills", async () => {
    const checksum = hashContent(REMOTE_MARKDOWN);
    mockGit("SKILL.md");

    const status = await checkSkillStatus({
      updatedAt: "2026-01-01",
      name: "git-two",
      source: { type: "git", repo: "acme/skills", ref: "main" },
      checksum,
    });

    expect(fetchResponse).toHaveBeenCalledWith(
      "https://raw.githubusercontent.com/acme/skills/aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa/SKILL.md"
    );
    expect(status.outdated).toBe(false);
    expect(status.remoteChecksum).toBe(checksum);
    expect(status.error).toBeUndefined();
  });

  it("requests a single listing per ref across skills in one command", async () => {
    mockGit("SKILL.md");
    const load = createTreeLoader();
    const ref = { owner: "demo", repo: "skills", ref: "main" };
    await Promise.all([load(ref), load({ ...ref, path: "skills/test" })]);
    expect(fetchTextMock).toHaveBeenCalledTimes(2);
    await load({ ...ref, ref: "v1" });
    expect(fetchTextMock).toHaveBeenCalledTimes(4);
  });

  it("returns an error for git skills missing repo metadata", async () => {
    const status = await checkSkillStatus({
      updatedAt: "2026-01-01",
      name: "git-broken",
      source: { type: "git" },
      checksum: "abc",
    });

    expect(status.trackable).toBe(true);
    expect(status.outdated).toBe(false);
    expect(status.error).toBe("Missing repo on git-sourced skill");
    expect(fetchTextMock).not.toHaveBeenCalled();
  });

  it("surfaces fetch failures without marking outdated", async () => {
    fetchTextMock.mockRejectedValue(new Error("Failed to fetch remote"));

    const status = await checkSkillStatus({
      updatedAt: "2026-01-01",
      name: "git-err",
      source: { type: "git", repo: "acme/skills" },
      checksum: "abc",
    });

    expect(status.outdated).toBe(false);
    expect(status.error).toBe("Failed to fetch remote");
  });
});
