import { createHash } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { fetchResponse, fetchText } from "./fetcher.js";
import { buildRawUrl, fetchJson, parseRepoRef, type RepoRef } from "./github.js";
import { assertSkillName } from "./paths.js";
import { parseSkillMarkdown } from "./skill-parser.js";
import type { SkillSource } from "./types.js";

export type RepoSkill = {
  name: string;
  path: string;
  skillFile: string;
  markdown?: string;
};

export type TreeEntry = {
  path: string;
  type: "blob" | "tree" | "commit";
  mode: string;
  size?: number;
  sha: string;
};

type TreeResponse = {
  tree: TreeEntry[];
  truncated?: boolean;
};

const SKILL_ROOTS = [
  "skills",
  "skill",
  ".skills",
  ".skill",
  "agents/skills",
  ".claude/skills",
  ".codex/skills",
  ".cursor/skills",
  ".opencode/skills",
];

function buildTreeUrl(ref: RepoRef): string {
  return `https://api.github.com/repos/${ref.owner}/${ref.repo}/git/trees/${ref.ref}?recursive=1`;
}

function normalizeSkillPath(filePath: string, basePath?: string): RepoSkill | null {
  if (!filePath.endsWith("/SKILL.md") && filePath !== "SKILL.md") {
    return null;
  }
  const normalized = basePath ? filePath.replace(`${basePath}/`, "") : filePath;
  const segments = normalized.split("/");
  if (segments.length === 1) {
    const name = basePath?.split("/").at(-1) ?? "";
    return { name, path: "", skillFile: normalized };
  }
  return {
    name: segments[segments.length - 2],
    path: segments.slice(0, -1).join("/"),
    skillFile: normalized,
  };
}

function filterSkills(entries: TreeEntry[], basePath?: string, includeAll = false): RepoSkill[] {
  const skills: RepoSkill[] = [];

  for (const entry of entries) {
    if (entry.type !== "blob") {
      continue;
    }
    if (
      basePath &&
      !entry.path.startsWith(`${basePath}/`) &&
      entry.path !== `${basePath}/SKILL.md`
    ) {
      continue;
    }

    const skill = normalizeSkillPath(entry.path, basePath);
    if (skill) {
      skills.push(skill);
    }
  }

  if (basePath || includeAll) {
    return skills;
  }

  return skills.filter((skill) => {
    if (skill.skillFile === "SKILL.md") {
      return true;
    }
    return SKILL_ROOTS.some((root) => skill.path.startsWith(root + "/"));
  });
}

type RepositoryTree = { revision: string; tree: TreeEntry[] };

function isCommit(ref: string): boolean {
  return /^[0-9a-f]{40}$/i.test(ref);
}

async function getTree(ref: RepoRef, revision?: string): Promise<RepositoryTree> {
  if (revision !== undefined && !isCommit(revision))
    throw new Error("Use a full 40-character GitHub commit SHA with --revision.");
  if (revision && isCommit(ref.ref) && ref.ref.toLowerCase() !== revision.toLowerCase())
    throw new Error("This source is pinned to a different commit.");
  const requested = revision ?? ref.ref;
  const { sha } = await fetchJson<{ sha: string }>(
    `https://api.github.com/repos/${ref.owner}/${ref.repo}/commits/${encodeURIComponent(requested)}`
  );
  if (
    typeof sha !== "string" ||
    !isCommit(sha) ||
    (isCommit(requested) && sha !== requested.toLowerCase())
  )
    throw new Error("GitHub did not return the requested commit.");
  const result = await fetchJson<TreeResponse>(buildTreeUrl({ ...ref, ref: sha }));
  if (result.truncated) throw new Error("GitHub returned an incomplete file list.");
  return { revision: sha, tree: result.tree };
}

// Resolve once per repository and ref. All downloads in this command use that commit.
export function createTreeLoader(revision?: string): (ref: RepoRef) => Promise<RepositoryTree> {
  const cache = new Map<string, Promise<RepositoryTree>>();
  return (ref) => {
    const key = buildTreeUrl(ref);
    const request = cache.get(key) ?? getTree(ref, revision);
    cache.set(key, request);
    return request;
  };
}

// GitHub identifies blobs by Git's object ID. This is a file comparison, not authentication.
export function gitBlobId(bytes: Uint8Array): string {
  return createHash("sha1").update(`blob ${bytes.length}\0`).update(bytes).digest("hex");
}

export function repoFiles(source: SkillSource, tree: TreeEntry[]): TreeEntry[] {
  const prefix = source.path ? source.path.replace(/\/$/, "") + "/" : "";
  // Each SKILL.md owns its directory. Selecting a parent must not install a nested skill.
  const nested = tree
    .filter(
      ({ path }) => path.startsWith(prefix) && path.slice(prefix.length).endsWith("/SKILL.md")
    )
    .map((entry) => path.posix.dirname(entry.path) + "/");
  const files: TreeEntry[] = [];
  for (const entry of tree) {
    if (entry.type === "tree" || !entry.path.startsWith(prefix)) continue;
    const relative = entry.path.slice(prefix.length);
    if (relative.toLowerCase() === "skill.json") continue;
    if (nested.some((directory) => entry.path.startsWith(directory))) continue;
    for (const part of relative.split("/")) assertSkillName(part);
    if (entry.type !== "blob" || !["100644", "100755"].includes(entry.mode) || !entry.sha) {
      throw new Error(`Unsupported repository entry: ${entry.path}. Expected a regular file.`);
    }
    files.push({ ...entry, path: relative });
  }
  if (!files.some((file) => file.path === "SKILL.md")) {
    throw new Error("SKILL.md missing from repository tree.");
  }
  return files;
}

export async function listRepoSkills(
  input: string,
  requested?: string
): Promise<{ ref: RepoRef; skills: RepoSkill[] } & RepositoryTree> {
  let ref = parseRepoRef(input);
  if (!ref) throw new Error("Unsupported repo URL or shorthand.");
  // A reviewed SHA alone does not tell us whether shorthand tracked main or master.
  if (requested && !ref.path && ref.ref === "main") {
    const info = await fetchJson<{ default_branch: string }>(
      `https://api.github.com/repos/${ref.owner}/${ref.repo}`
    );
    if (info.default_branch === "master") ref = { ...ref, ref: "master" };
  }
  let snapshot: RepositoryTree;
  try {
    snapshot = await getTree(ref, requested);
  } catch (error) {
    if (
      requested ||
      ref.ref !== "main" ||
      ref.path ||
      !(error instanceof Error && error.message.includes(": 404"))
    )
      throw error;
    ref = { ...ref, ref: "master" };
    snapshot = await getTree(ref, requested);
  }
  const { tree, revision } = snapshot;
  const skills = filterSkills(tree, ref.path, ref.repo.toLowerCase() === "skills" && !ref.path);
  if (!skills.length) throw new Error("No skills found in repository.");
  const root = skills.find((skill) => !skill.path && !ref.path);
  if (root) {
    const entry = tree.find((file) => file.path === "SKILL.md");
    if (!entry) throw new Error("Missing root SKILL.md");
    root.markdown = await fetchRepoFile({ ...ref, ref: revision }, entry);
    root.name = parseSkillMarkdown(root.markdown).name || ref.repo;
  }
  return { ref, skills, tree, revision };
}

export async function fetchRepoBytes(ref: RepoRef, file: TreeEntry): Promise<Uint8Array> {
  const filePath = [ref.path, file.path].filter(Boolean).join("/");
  const response = await fetchResponse(buildRawUrl(ref, filePath));
  const bytes = new Uint8Array(await response.arrayBuffer());
  if (gitBlobId(bytes) !== file.sha) {
    throw new Error(
      `Downloaded file differs from the repository listing: ${filePath}. Retry the check.`
    );
  }
  return bytes;
}

export async function fetchRepoFile(ref: RepoRef, file: TreeEntry): Promise<string> {
  return new TextDecoder("utf-8", { fatal: true }).decode(await fetchRepoBytes(ref, file));
}

export function gitRef(source: SkillSource): RepoRef {
  if (!source.repo) throw new Error("Missing repo on git-sourced skill");
  const parts = source.repo.split("/");
  if (parts.length !== 2 || !parts.every(Boolean))
    throw new Error(`Invalid git repo ref: ${source.repo}`);
  return {
    owner: parts[0],
    repo: parts[1],
    ref: source.ref ?? "main",
    path: source.path?.replace(/\/$/, ""),
  };
}

export function downloadRef(source: SkillSource): RepoRef {
  const ref = gitRef(source);
  return { ...ref, ref: source.revision ?? ref.ref };
}

export async function fetchSourceMarkdown(
  source: SkillSource,
  files: TreeEntry[]
): Promise<string> {
  if (source.type === "url") {
    if (!source.url) throw new Error("Missing url on url-sourced skill");
    return fetchText(source.url);
  }
  const markdown = files.find((file) => file.path === "SKILL.md");
  if (!markdown) throw new Error("Missing SKILL.md");
  return fetchRepoFile(downloadRef(source), markdown);
}

// SKILL.md and Skillbox's own skill.json are written by storeSkill.
export async function writeRepoExtras(
  source: SkillSource,
  directory: string,
  files: TreeEntry[]
): Promise<void> {
  const ref = downloadRef(source);
  for (const entry of files) {
    if (entry.path === "SKILL.md") continue;
    const target = path.join(directory, entry.path);
    const bytes = await fetchRepoBytes(ref, entry);
    await fs.mkdir(path.dirname(target), { recursive: true });
    await fs.writeFile(target, bytes, {
      flag: "wx",
      mode: entry.mode === "100755" ? 0o755 : 0o644,
    });
  }
}
