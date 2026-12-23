import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { agentPaths, isAgentId } from "./agents.js";
import { loadConfig } from "./config.js";
import {
  checkDirectory,
  checkParentDirectories,
  inspectPath,
  removeDirectory,
  writeDirectory,
} from "./managed-files.js";
import { skillboxRoot } from "./paths.js";
import { buildProjectAgentPaths } from "./project-paths.js";
import { findProject, loadProjects } from "./projects.js";
import { ensureProjectRegistered, resolveRuntime } from "./runtime.js";
import { skillDir, verifySkill } from "./skill-store.js";
import type { IndexedSkill, SkillInstall } from "./types.js";

export async function resolveInstalls(
  name: string,
  options: { global?: boolean; agents?: string; dryRun?: boolean },
  existing?: IndexedSkill
): Promise<SkillInstall[]> {
  const { projectRoot, scope, agentList } = await resolveRuntime(options);
  const project = await ensureProjectRegistered(projectRoot, scope, options.dryRun);
  const paths = buildProjectAgentPaths(projectRoot, project);
  const targets = new Map<string, SkillInstall>();
  const legacyCodex = path.join(
    scope === "user" ? os.homedir() : projectRoot,
    ".codex",
    "skills",
    name
  );
  for (const agent of agentList) {
    for (const base of paths[agent][scope]) {
      // Keep an existing Codex install on its recorded path until explicitly removed.
      const reuseLegacy =
        agent === "codex" &&
        (scope === "user" || !project?.agentPaths?.codex) &&
        existing?.installs?.some(
          (i) => i.agent === "codex" && i.scope === scope && i.path === legacyCodex
        );
      const target = reuseLegacy ? legacyCodex : path.join(base, name);
      const prior =
        targets.get(target) ?? existing?.installs?.find((install) => install.path === target);
      if (prior?.mode === "external") throw new Error(`Externally managed skill: ${target}`);
      const agents = new Set([
        ...(prior && prior.scope === scope ? [prior.agent, ...(prior.alsoFor ?? [])] : []),
        agent,
      ]);
      const [primary, ...alsoFor] = agents;
      targets.set(target, {
        ...prior,
        agent: primary,
        alsoFor: alsoFor.length ? alsoFor : undefined,
        scope,
        path: target,
        projectRoot: scope === "project" ? projectRoot : undefined,
      });
    }
  }
  if (!targets.size) throw new Error("No install targets. Specify --agents.");
  return [...targets.values()];
}

type CheckedInstall = {
  install: SkillInstall;
  current: "missing" | "symlink" | "copy";
  legacyAlias: boolean;
};

// Old indexes include skipped targets. An index entry alone cannot establish ownership.
export async function checkInstalls(
  name: string,
  installs: SkillInstall[],
  previewNewProject = false
): Promise<CheckedInstall[]> {
  const source = skillDir(name);
  const projects = installs.some((i) => i.scope === "project") ? await loadProjects() : undefined;
  const checked: CheckedInstall[] = [];
  for (const install of installs) {
    const { agent, scope, mode, path: target } = install;
    const root = scope === "user" ? os.homedir() : install.projectRoot;
    if (
      !root ||
      !path.isAbsolute(root) ||
      path.resolve(root) !== root ||
      (scope !== "project" && scope !== "user") ||
      !isAgentId(agent) ||
      mode === "external"
    ) {
      throw new Error(`Cannot manage this install: ${target}`);
    }
    const project = scope === "project" && projects ? findProject(projects, root) : undefined;
    if (scope === "project" && !project && !previewNewProject)
      throw new Error(`Project not registered: ${root}`);
    const paths = buildProjectAgentPaths(root, project);
    const validPath =
      paths[agent][scope].some((base) => path.join(base, name) === target) ||
      (agent === "codex" &&
        (scope === "user" || !project?.agentPaths?.codex) &&
        path.join(root, ".codex", "skills", name) === target);
    // Old releases also recorded Claude links for these agents. Never recreate them.
    const legacyAlias =
      !validPath &&
      !mode &&
      ["opencode", "cursor", "amp"].includes(agent) &&
      agentPaths(root).claude[scope].some((base) => path.join(base, name) === target);
    if (
      (!validPath && !legacyAlias) ||
      target === skillboxRoot() ||
      target.startsWith(skillboxRoot() + path.sep)
    ) {
      throw new Error(`Invalid install path for ${agent}: ${target}`);
    }
    await checkParentDirectories(root, path.dirname(target));
    const stat = await inspectPath(target);
    if (!stat) {
      checked.push({ install, current: "missing", legacyAlias });
    } else if (
      stat.isSymbolicLink() &&
      (!mode || mode === "symlink") &&
      path.resolve(path.dirname(target), await fs.readlink(target)) === source
    ) {
      checked.push({ install, current: "symlink", legacyAlias });
    } else if (stat.isDirectory() && mode === "copy") {
      await checkDirectory(target, install.copyChecksum);
      checked.push({ install, current: "copy", legacyAlias });
    } else {
      throw new Error(
        `Refusing to overwrite or remove an existing file, link or directory: ${target}`
      );
    }
  }
  return checked;
}

export async function syncInstalls(skill: IndexedSkill, targets: CheckedInstall[]): Promise<void> {
  const source = skillDir(skill.name);
  const digest = await verifySkill(skill);
  const { installMode } = await loadConfig();
  for (const { install, current, legacyAlias } of targets) {
    if (legacyAlias) continue;
    const target = install.path;
    const root = install.scope === "user" ? os.homedir() : install.projectRoot;
    if (!root) throw new Error("Missing project root");
    await checkParentDirectories(root, path.dirname(target));
    if (current === "symlink") {
      install.mode = "symlink";
      continue;
    }
    const mode = install.mode ?? installMode;
    if (mode === "symlink") {
      await fs.mkdir(path.dirname(target), { recursive: true });
      await fs.symlink(source, target, "dir");
    } else if (mode === "copy") {
      if (current !== "copy" || install.copyChecksum !== digest) {
        install.copyChecksum = await writeDirectory(
          target,
          (dir) => fs.cp(source, dir, { recursive: true }),
          current === "copy" ? install.copyChecksum : undefined
        );
      }
    } else {
      throw new Error(`Unsupported install mode for ${target}`);
    }
    install.mode = mode;
  }
}

export async function removeInstalls(name: string, installs: SkillInstall[]): Promise<string[]> {
  const targets = await checkInstalls(name, installs);
  const removed: string[] = [];
  for (const { install, current, legacyAlias } of targets) {
    if (current === "missing") continue;
    if (current === "symlink") {
      await fs.unlink(install.path);
      if (!legacyAlias) install.mode = "symlink";
    } else if (install.copyChecksum) {
      await removeDirectory(install.path, install.copyChecksum);
    }
    removed.push(install.path);
  }
  return removed;
}
