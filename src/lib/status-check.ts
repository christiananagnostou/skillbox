import { ModifiedDirectoryError } from "./managed-files.js";
import { checkInstalls } from "./sync.js";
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
import { captureFile, renderDiff, type LocalFile } from "./update-diff.js";
import type { IndexedSkill, SkillSource } from "./types.js";

export type FileChanges = {
  added: string[];
  modified: string[];
  removed: string[];
};

type InstallIssue = {
  path: string;
  state: "missing" | "stale" | "modified" | "conflict";
  message?: string;
};

export type SkillStatus = {
  name: string;
  source: string;
  trackable: boolean;
  outdated: boolean;
  localChecksum: string;
  disabled: boolean;
  installIssues: InstallIssue[];
  locallyModified?: boolean;
  revision?: string;
  remoteChecksum?: string;
  changes?: FileChanges;
  error?: string;
};

type UpdatePlan = {
  previous: string;
  source: SkillSource;
  diff?: string;
  files: TreeEntry[];
  markdown: string;
  remoteChecksum: string;
  changes: FileChanges;
  outdated: boolean;
};

export async function planUpdate(
  skill: IndexedSkill,
  loadTree: ReturnType<typeof createTreeLoader>,
  diff = false
): Promise<UpdatePlan> {
  const local = diff ? new Map<string, LocalFile>() : undefined;
  const installed = new Map<string, { sha: string; executable: boolean }>();
  const previous = await verifySkill(skill, (file, bytes, mode) => {
    if (file !== "skill.json") local?.set(file, captureFile(bytes, mode));
    if (file !== "skill.json" && file !== "SKILL.md") {
      installed.set(file, { sha: gitBlobId(bytes), executable: Boolean(mode & 0o111) });
    }
  });
  const snapshot = skill.source.type === "git" ? await loadTree(gitRef(skill.source)) : undefined;
  const source = snapshot ? { ...skill.source, revision: snapshot.revision } : skill.source;
  const files = snapshot ? repoFiles(source, snapshot.tree) : [];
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
  return {
    previous,
    files,
    markdown,
    remoteChecksum,
    changes,
    outdated,
    source,
    diff: local ? await renderDiff(source, files, markdown, changes, local) : undefined,
  };
}

export async function checkSkillStatus(
  skill: IndexedSkill,
  loadTree = createTreeLoader()
): Promise<SkillStatus> {
  const status: SkillStatus = {
    name: skill.name,
    source: skill.source.type,
    trackable: skill.source.type === "git" || skill.source.type === "url",
    outdated: false,
    localChecksum: skill.checksum,
    disabled: Boolean(skill.disabled),
    installIssues: [],
  };
  if (!skill.disabled) {
    for (const install of skill.installs ?? []) {
      if (install.mode === "external") continue;
      const { path } = install;
      try {
        const [{ current, legacyAlias }] = await checkInstalls(skill.name, [install]);
        if (current === "missing" && !legacyAlias)
          status.installIssues.push({ path, state: "missing" });
        if (current === "copy" && skill.treeChecksum && install.copyChecksum !== skill.treeChecksum)
          status.installIssues.push({ path, state: "stale" });
      } catch (error) {
        status.installIssues.push({
          path,
          state: error instanceof ModifiedDirectoryError ? "modified" : "conflict",
          message: getErrorMessage(error),
        });
      }
    }
  }
  try {
    if (!status.trackable) {
      await verifySkill(skill);
      return status;
    }
    const { remoteChecksum, changes, outdated, source } = await planUpdate(skill, loadTree);
    return { ...status, revision: source.revision, remoteChecksum, changes, outdated };
  } catch (error) {
    return {
      ...status,
      locallyModified: error instanceof ModifiedDirectoryError,
      error: getErrorMessage(error, "Failed to check"),
    };
  }
}
