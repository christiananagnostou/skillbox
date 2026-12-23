import path from "node:path";
import type { IndexedSkill, SkillInstall } from "./types.js";

export function isProjectInstall(
  install: SkillInstall
): install is SkillInstall & { projectRoot: string } {
  return install.scope === "project" && Boolean(install.projectRoot);
}

export function isUserInstall(install: SkillInstall): install is SkillInstall & { scope: "user" } {
  return install.scope === "user";
}

export function isSharedPath(target: string): boolean {
  return (
    path.basename(path.dirname(target)) === "skills" &&
    path.basename(path.dirname(path.dirname(target))) === ".agents"
  );
}

export function formatInstallTarget(install: SkillInstall): string {
  // Previous releases attributed the shared skills/ folder to Claude.
  if (
    !install.mode &&
    isProjectInstall(install) &&
    path.dirname(install.path) === path.join(install.projectRoot, "skills")
  ) {
    return "skills/ [legacy]";
  }
  const agents = [install.agent, ...(install.alsoFor ?? [])].join(",");
  return (
    agents +
    (isSharedPath(install.path) ? " [shared]" : "") +
    (install.mode === "external" ? " [external]" : "")
  );
}

export function collectProjectSkills(skills: IndexedSkill[]): Map<string, string[]> {
  const map = new Map<string, string[]>();
  for (const skill of skills) {
    for (const install of skill.installs ?? []) {
      if (!isProjectInstall(install)) {
        continue;
      }
      const existing = map.get(install.projectRoot) ?? [];
      if (!existing.includes(skill.name)) {
        existing.push(skill.name);
        map.set(install.projectRoot, existing);
      }
    }
  }
  return map;
}

export function getProjectSkills(skills: IndexedSkill[], projectRoot: string): string[] {
  const map = collectProjectSkills(skills);
  return (map.get(projectRoot) ?? []).sort();
}
