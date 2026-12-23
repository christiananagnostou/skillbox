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

export function formatInstallTarget(install: SkillInstall): string {
  // Previous releases attributed the shared skills/ folder to Claude.
  if (
    !install.mode &&
    isProjectInstall(install) &&
    path.dirname(install.path) === path.join(install.projectRoot, "skills")
  ) {
    return "skills/ [legacy]";
  }
  return install.mode === "external" ? `${install.agent} [external]` : install.agent;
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
