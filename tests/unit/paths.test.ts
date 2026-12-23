import { describe, expect, it } from "vitest";
import { skillDir } from "../../src/lib/skill-store.js";
import { buildMetadata, parseSkillMarkdown } from "../../src/lib/skill-parser.js";

describe("skill names", () => {
  it.each([
    "",
    ".",
    "..",
    "../other",
    "a/b",
    "a\\b",
    "C:drive",
    "nul.txt",
    "a\u0000b",
    "trailing.",
    " padded",
  ])("rejects %j before resolving or writing", (name) => {
    expect(() => skillDir(name)).toThrow();
    expect(() => buildMetadata(parseSkillMarkdown("text"), { type: "local" }, name)).toThrow();
  });
  it.each(["my-skill", "existing_name", "name.v2", "legacy name"])("accepts %s", (name) => {
    expect(() => skillDir(name)).not.toThrow();
  });
});
