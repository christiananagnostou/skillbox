import { getErrorMessage } from "./command.js";
import {
  createTreeLoader,
  fetchSourceMarkdown,
  gitBlobId,
  gitRef,
  repoFiles,
  type TreeEntry,
} from "./repo-skills.js";
import { hashContent, verifySkill } from "./skill-store.js";
import type { IndexedSkill } from "./types.js";

export type FileChanges = {
  added: string[];
  modified: string[];
  removed: string[];
};

export type SkillStatus = {
  name: string;
  source: string;
  trackable: boolean;
  outdated: boolean;
  localChecksum: string;
  remoteChecksum?: string;
  changes?: FileChanges;
  error?: string;
};

type UpdatePlan = {
  previous: string;
  files: TreeEntry[];
  markdown: string;
  remoteChecksum: string;
  changes: FileChanges;
  outdated: boolean;
};

export async function planUpdate(
  skill: IndexedSkill,
  loadTree: ReturnType<typeof createTreeLoader>
): Promise<UpdatePlan> {
  const { source } = skill;
  const installed = new Map<string, { sha: string; executable: boolean }>();
  const previous = await verifySkill(skill, (file, bytes, mode) => {
    if (file !== "skill.json" && file !== "SKILL.md") {
      installed.set(file, { sha: gitBlobId(bytes), executable: Boolean(mode & 0o111) });
    }
  });
  const files = source.type === "git" ? repoFiles(source, await loadTree(gitRef(source))) : [];
  const markdown = await fetchSourceMarkdown(source, files);
  const remoteChecksum = hashContent(markdown);
  const added: string[] = [];
  const modified = remoteChecksum === skill.checksum ? [] : ["SKILL.md"];
  for (const file of files) {
    if (file.path === "SKILL.md") continue;
    const local = installed.get(file.path);
    if (!local) added.push(file.path);
    else if (
      local.sha !== file.sha ||
      (process.platform !== "win32" && local.executable !== (file.mode === "100755"))
    ) {
      modified.push(file.path);
    }
    installed.delete(file.path);
  }
  const changes = {
    added: added.sort(),
    modified: modified.sort(),
    removed: [...installed.keys()].sort(),
  };
  const outdated = added.length + modified.length + changes.removed.length > 0;
  return { previous, files, markdown, remoteChecksum, changes, outdated };
}

export async function checkSkillStatus(
  skill: IndexedSkill,
  loadTree = createTreeLoader()
): Promise<SkillStatus> {
  const status = {
    name: skill.name,
    source: skill.source.type,
    trackable: skill.source.type === "git" || skill.source.type === "url",
    outdated: false,
    localChecksum: skill.checksum,
  };
  if (!status.trackable) return status;
  try {
    const { remoteChecksum, changes, outdated } = await planUpdate(skill, loadTree);
    return { ...status, remoteChecksum, changes, outdated };
  } catch (error) {
    return { ...status, error: getErrorMessage(error, "Failed to check") };
  }
}
