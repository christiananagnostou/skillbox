import os from "node:os";
import path from "node:path";

export function skillboxRoot(): string {
  return path.join(os.homedir(), ".config", "skillbox");
}

export function skillboxSkillsDir(): string {
  return path.join(skillboxRoot(), "skills");
}

export function rollbackPath(name: string, digest: string): string {
  assertSkillName(name);
  if (!/^[0-9a-f]{64}$/.test(digest)) throw new Error("Invalid rollback checksum.");
  return path.join(skillboxRoot(), "rollback", name, digest);
}

export function skillboxIndexPath(): string {
  return path.join(skillboxRoot(), "index.json");
}

export function skillboxProjectsPath(): string {
  return path.join(skillboxRoot(), "projects.json");
}

export function assertSkillName(name: string): void {
  if (
    typeof name !== "string" ||
    !name ||
    name !== name.trim() ||
    name.endsWith(".") ||
    name.startsWith("-") ||
    /[<>:"/\\|?*]/.test(name) ||
    /\p{Cc}/u.test(name) ||
    /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\.|$)/i.test(name)
  ) {
    throw new Error("Invalid skill name. Use a single directory name without path separators.");
  }
}
