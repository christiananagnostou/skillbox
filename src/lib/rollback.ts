import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import {
  checkDirectory,
  checkParentDirectories,
  inspectPath,
  removeDirectory,
  saveJson,
  writeDirectory,
} from "./managed-files.js";
import { rollbackPath } from "./paths.js";
import { skillDir } from "./skill-store.js";
import type { IndexedSkill, PreviousVersion, SkillMetadata } from "./types.js";

export function previousVersion(skill: IndexedSkill, treeChecksum: string): PreviousVersion {
  return {
    treeChecksum,
    checksum: skill.checksum,
    updatedAt: skill.updatedAt,
    revision: skill.source.revision,
  };
}

// A manually deleted backup should not prevent future updates or removal.
export async function checkPrevious(
  name: string,
  previous?: PreviousVersion
): Promise<string | undefined> {
  if (!previous) return;
  const directory = rollbackPath(name, previous.treeChecksum);
  await checkParentDirectories(os.homedir(), path.dirname(directory));
  if (!(await inspectPath(directory))) return;
  await checkDirectory(directory, previous.treeChecksum);
  return directory;
}

export async function discardPrevious(name: string, previous: PreviousVersion): Promise<void> {
  const directory = await checkPrevious(name, previous);
  if (directory) await removeDirectory(directory, previous.treeChecksum);
}

export async function restorePrevious(
  skill: IndexedSkill,
  previous: PreviousVersion,
  directory: string,
  current: string
): Promise<void> {
  const source = { ...skill.source, revision: previous.revision };
  const treeChecksum = await writeDirectory(
    skillDir(skill.name),
    async (temp) => {
      await fs.cp(directory, temp, { recursive: true });
      await checkDirectory(temp, previous.treeChecksum);
      const file = path.join(temp, "skill.json");
      const metadata = JSON.parse(await fs.readFile(file, "utf8")) as SkillMetadata;
      if (
        metadata.name !== skill.name ||
        metadata.checksum !== previous.checksum ||
        metadata.source.type !== source.type ||
        metadata.source.repo !== source.repo ||
        metadata.source.path !== source.path ||
        metadata.source.url !== source.url ||
        metadata.source.revision !== previous.revision
      ) {
        throw new Error("The rollback files do not match this skill.");
      }
      // Keep user metadata edited since the update, along with the current install targets.
      const labels = { tags: skill.tags, categories: skill.categories, namespace: skill.namespace };
      if (
        JSON.stringify(labels) !==
        JSON.stringify({
          tags: metadata.tags,
          categories: metadata.categories,
          namespace: metadata.namespace,
        })
      )
        await saveJson(file, { ...metadata, ...labels });
    },
    current
  );
  Object.assign(skill, {
    source,
    checksum: previous.checksum,
    treeChecksum,
    updatedAt: previous.updatedAt,
  });
  delete skill.lastChecked;
}
