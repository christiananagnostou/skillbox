import crypto from "node:crypto";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import {
  checkDirectory,
  checkParentDirectories,
  treeChecksum,
  type VisitFile,
  writeDirectory,
} from "./managed-files.js";
import { assertSkillName, rollbackPath, skillboxRoot, skillboxSkillsDir } from "./paths.js";
import { buildMetadata, parseSkillMarkdown } from "./skill-parser.js";
import type { IndexedSkill, SkillMetadata, SkillIndex } from "./types.js";

export function skillDir(name: string): string {
  assertSkillName(name);
  return path.join(skillboxSkillsDir(), name);
}

export async function checkStore(): Promise<void> {
  await checkParentDirectories(os.homedir(), skillboxSkillsDir());
}

export async function readSkillMetadata(name: string): Promise<SkillMetadata> {
  const content = await fs.readFile(path.join(skillDir(name), "skill.json"), "utf8");
  return JSON.parse(content) as SkillMetadata;
}

export async function verifySkill(skill: IndexedSkill, onFile?: VisitFile): Promise<string> {
  await checkStore();
  const directory = skillDir(skill.name);
  if (skill.treeChecksum) {
    await checkDirectory(directory, skill.treeChecksum, onFile);
    return skill.treeChecksum;
  }

  // 0.3.7 recorded only the markdown checksum and appended a newline for local and URL sources.
  const checksum = await treeChecksum(directory, onFile);
  const metadata = await readSkillMetadata(skill.name);
  const markdown = await fs.readFile(path.join(directory, "SKILL.md"), "utf8");
  const legacyNewline =
    skill.source.type !== "git" &&
    markdown.endsWith("\n") &&
    hashContent(markdown.slice(0, -1)) === skill.checksum;
  if (
    metadata.name !== skill.name ||
    metadata.checksum !== skill.checksum ||
    metadata.source.type !== skill.source.type ||
    metadata.source.repo !== skill.source.repo ||
    metadata.source.path !== skill.source.path ||
    metadata.source.url !== skill.source.url ||
    (hashContent(markdown) !== skill.checksum && !legacyNewline)
  ) {
    throw new Error(
      `Cannot verify legacy skill files in ${directory}. Back them up and move them aside first.`
    );
  }
  return checksum;
}

// A v0.3.7 index can't distinguish supporting files from files the user added.
export async function backupLegacySkill(
  skill: IndexedSkill,
  checksum: string
): Promise<string | undefined> {
  if (skill.treeChecksum) return;
  const directory = skillDir(skill.name);
  if ((await fs.readdir(directory)).length === 2) return;
  const backups = path.join(skillboxRoot(), "backups");
  await checkParentDirectories(os.homedir(), backups);
  await fs.mkdir(backups, { recursive: true });
  const backup = await fs.mkdtemp(path.join(backups, "legacy-"));
  await fs.cp(directory, backup, { recursive: true });
  await checkDirectory(backup, checksum);
  return backup;
}

export type WriteExtras = (directory: string) => Promise<void>;

export async function storeSkill(
  metadata: SkillMetadata,
  markdown: string,
  writeExtras?: WriteExtras,
  previousChecksum?: string
): Promise<IndexedSkill> {
  await checkStore();
  const { name, source, checksum, updatedAt } = metadata;
  const digest = await writeDirectory(
    skillDir(name),
    async (directory) => {
      await fs.writeFile(path.join(directory, "SKILL.md"), markdown, { flag: "wx" });
      await fs.writeFile(
        path.join(directory, "skill.json"),
        JSON.stringify(metadata, null, 2) + "\n",
        { flag: "wx" }
      );
      await writeExtras?.(directory);
    },
    previousChecksum,
    previousChecksum ? rollbackPath(name, previousChecksum) : undefined
  );
  return { name, source, checksum, updatedAt, treeChecksum: digest };
}

export function hashContent(content: string): string {
  return crypto.createHash("sha256").update(content).digest("hex");
}

export async function readSkillDirEntries(
  dir: string
): Promise<{ subcommands: string[]; extraFiles: string[] }> {
  try {
    const entries = await fs.readdir(dir);
    const subcommands: string[] = [];
    const extraFiles: string[] = [];
    for (const e of entries) {
      if (e === "SKILL.md" || e === "skill.json") continue;
      if (e.endsWith(".md")) subcommands.push(e.replace(/\.md$/, ""));
      else extraFiles.push(e);
    }
    return { subcommands: subcommands.sort(), extraFiles: extraFiles.sort() };
  } catch {
    return { subcommands: [], extraFiles: [] };
  }
}

export async function importSkillFromDir(
  skillFile: string,
  index: SkillIndex,
  skipExisting = false
): Promise<IndexedSkill | null> {
  const markdown = await fs.readFile(skillFile, "utf8");
  const parsed = parseSkillMarkdown(markdown);
  if (!parsed.description) return null;
  const metadata = buildMetadata(parsed, { type: "local" });
  if (index.skills.some((skill) => skill.name === metadata.name)) {
    if (skipExisting) return null;
    throw new Error(`A skill named ${metadata.name} is already indexed.`);
  }
  return storeSkill(metadata, markdown);
}
