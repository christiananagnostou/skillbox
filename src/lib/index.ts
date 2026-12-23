import fs from "node:fs/promises";
import { checkStateFile, saveJson } from "./managed-files.js";
import { assertSkillName, skillboxIndexPath } from "./paths.js";
import type { SkillIndex } from "./types.js";

function emptyIndex(): SkillIndex {
  return { version: 1, skills: [] };
}

export async function loadIndex(): Promise<SkillIndex> {
  const filePath = skillboxIndexPath();
  await checkStateFile(filePath);
  try {
    const content = await fs.readFile(filePath, "utf8");
    const index = JSON.parse(content) as SkillIndex;
    for (const skill of index.skills) assertSkillName(skill.name);
    return index;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      return emptyIndex();
    }
    throw error;
  }
}

export async function saveIndex(index: SkillIndex): Promise<void> {
  await saveJson(skillboxIndexPath(), index);
}

export function upsertSkill(index: SkillIndex, skill: SkillIndex["skills"][number]): SkillIndex {
  const next = { ...index, skills: [...index.skills] };
  const existingIndex = next.skills.findIndex((item) => item.name === skill.name);
  if (existingIndex === -1) {
    next.skills.push(skill);
    return next;
  }

  const existing = next.skills[existingIndex];
  const mergedInstalls = mergeInstalls(existing.installs, skill.installs);

  next.skills[existingIndex] = { ...existing, ...skill, installs: mergedInstalls };
  return next;
}

function mergeInstalls(
  existing: SkillIndex["skills"][number]["installs"],
  incoming: SkillIndex["skills"][number]["installs"]
): SkillIndex["skills"][number]["installs"] {
  if (!existing && !incoming) return undefined;
  if (!existing) return incoming;
  if (!incoming) return existing;

  const byPath = new Map([...existing, ...incoming].map((install) => [install.path, install]));
  return [...byPath.values()];
}

export function sortIndex(index: SkillIndex): SkillIndex {
  const skills = [...index.skills].sort((a, b) => a.name.localeCompare(b.name));
  return { ...index, skills };
}

export function ensureIndexSchema(index: SkillIndex): SkillIndex {
  if (!index.version) {
    return { version: 1, skills: index.skills ?? [] };
  }
  return index;
}
