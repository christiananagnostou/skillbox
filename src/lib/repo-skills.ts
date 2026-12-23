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

type TreeEntry = {
  path: string;
  type: "blob" | "tree";
  mode?: string;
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

async function getTree(ref: RepoRef): Promise<TreeEntry[]> {
  const result = await fetchJson<TreeResponse>(buildTreeUrl(ref));
  if (result.truncated) throw new Error("GitHub returned an incomplete file list.");
  return result.tree;
}

export async function listRepoSkills(
  input: string
): Promise<{ ref: RepoRef; skills: RepoSkill[]; tree: TreeEntry[] }> {
  let ref = parseRepoRef(input);
  if (!ref) throw new Error("Unsupported repo URL or shorthand.");
  let tree: TreeEntry[];
  try {
    tree = await getTree(ref);
  } catch (error) {
    if (
      ref.ref !== "main" ||
      ref.path ||
      !(error instanceof Error && error.message.includes(": 404"))
    )
      throw error;
    ref = { ...ref, ref: "master" };
    tree = await getTree(ref);
  }
  const skills = filterSkills(tree, ref.path, ref.repo.toLowerCase() === "skills" && !ref.path);
  if (!skills.length) throw new Error("No skills found in repository.");
  const root = skills.find((skill) => !skill.path && !ref.path);
  if (root) {
    root.markdown = await fetchRepoFile(ref, "SKILL.md");
    root.name = parseSkillMarkdown(root.markdown).name || ref.repo;
  }
  return { ref, skills, tree };
}

export async function fetchRepoFile(ref: RepoRef, filePath: string): Promise<string> {
  return fetchText(buildRawUrl(ref, filePath));
}

export function gitRef(source: SkillSource): RepoRef {
  if (!source.repo) throw new Error("Missing repo on git-sourced skill");
  const parts = source.repo.split("/");
  if (parts.length !== 2 || !parts.every(Boolean))
    throw new Error(`Invalid git repo ref: ${source.repo}`);
  return { owner: parts[0], repo: parts[1], ref: source.ref ?? "main" };
}

export async function fetchSourceMarkdown(source: SkillSource): Promise<string> {
  if (source.type === "url") {
    if (!source.url) throw new Error("Missing url on url-sourced skill");
    return fetchText(source.url);
  }
  const ref = gitRef(source);
  const prefix = source.path?.replace(/\/$/, "");
  return fetchRepoFile(ref, prefix ? `${prefix}/SKILL.md` : "SKILL.md");
}

// SKILL.md and Skillbox's own skill.json are written by storeSkill.
export async function writeRepoExtras(
  source: SkillSource,
  directory: string,
  tree?: TreeEntry[]
): Promise<void> {
  const ref = gitRef(source);
  const entries = tree ?? (await getTree(ref));
  const prefix = source.path ? source.path.replace(/\/$/, "") + "/" : "";
  if (!entries.some((e) => e.type === "blob" && e.path === prefix + "SKILL.md"))
    throw new Error("SKILL.md missing from repository tree.");
  for (const entry of entries) {
    if (entry.type !== "blob" || !entry.path.startsWith(prefix)) continue;
    const relative = entry.path.slice(prefix.length);
    if (relative.toLowerCase() === "skill.json" || relative === "SKILL.md") continue;
    for (const part of relative.split("/")) assertSkillName(part);
    const target = path.join(directory, relative);
    const response = await fetchResponse(buildRawUrl(ref, entry.path));
    await fs.mkdir(path.dirname(target), { recursive: true });
    await fs.writeFile(target, new Uint8Array(await response.arrayBuffer()), {
      flag: "wx",
      mode: entry.mode === "100755" ? 0o755 : 0o644,
    });
  }
}
