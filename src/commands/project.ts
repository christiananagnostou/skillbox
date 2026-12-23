import path from "node:path";
import type { Command } from "commander";
import { allAgents, isAgentId } from "../lib/agents.js";
import { handleCommandError } from "../lib/command.js";
import { discoverSkills } from "../lib/discovery.js";
import { collect } from "../lib/fs-utils.js";
import { loadIndex, saveIndex, sortIndex, upsertSkill } from "../lib/index.js";
import { collectProjectSkills, getProjectSkills, isProjectInstall } from "../lib/installs.js";
import { isJsonEnabled, printInfo, printJson } from "../lib/output.js";
import { buildProjectAgentPaths, resolveAgentPath } from "../lib/project-paths.js";
import { resolveProjectPath } from "../lib/project-root.js";
import { loadProjects, saveProjects, upsertProject } from "../lib/projects.js";
import { importSkillFromDir } from "../lib/skill-store.js";
import { checkInstalls, syncInstalls } from "../lib/sync.js";

async function discoverProjectSkills(projectRoot: string): Promise<string[]> {
  const registry = await loadProjects();
  const project = registry.projects.find((entry) => entry.root === projectRoot);
  const paths = buildProjectAgentPaths(projectRoot, project);
  const roots = new Map<string, string>([[path.join(projectRoot, "skills"), "project"]]);
  for (const agent of allAgents) {
    for (const root of paths[agent].project) roots.set(root, agent);
  }
  if (!project?.agentPaths?.codex) roots.set(path.join(projectRoot, ".codex", "skills"), "codex");
  const discovered = await discoverSkills([...roots.keys()]);

  if (discovered.length === 0) {
    return [];
  }

  const index = await loadIndex();
  const imported: string[] = [];

  for (const skill of discovered) {
    if (index.skills.some((entry) => entry.name === skill.name)) continue;
    const data = await importSkillFromDir(skill.skillFile, index, true);
    if (!data) {
      continue;
    }

    const updated = upsertSkill(index, {
      ...data,
      installs: [
        {
          scope: "project",
          agent: roots.get(path.dirname(skill.skillDir)) ?? "project",
          path: skill.skillDir,
          projectRoot,
          mode: "external",
        },
      ],
    });
    index.skills = updated.skills;
    imported.push(data.name);
    await saveIndex(sortIndex(index));
  }

  return imported;
}

function parseAgentPaths(root: string, entries: string[]): Record<string, string[]> {
  const overrides: Record<string, string[]> = {};
  for (const entry of entries) {
    const [agent, ...parts] = entry.split("=");
    const pathValue = parts.join("=");
    if (!isAgentId(agent) || !pathValue) {
      throw new Error(`Invalid --agent-path: ${entry}. Use agent=path.`);
    }
    const existing = overrides[agent] ?? [];
    overrides[agent] = [...existing, resolveAgentPath(root, pathValue)];
  }
  return overrides;
}

export function registerProject(program: Command): void {
  const project = program.command("project").description("Manage projects");

  project
    .command("add")
    .description("Register a project and import skills from its skills/ directory")
    .argument("<path>", "Project path")
    .option("--agent-path <agentPath>", "Agent path override (agent=path)", collect)
    .option("--json", "JSON output")
    .action(async (inputPath, options) => {
      try {
        const resolved = await resolveProjectPath(inputPath);
        const index = await loadProjects();
        const updated = upsertProject(index, resolved);
        const overrides = parseAgentPaths(resolved, options.agentPath ?? []);

        const merged = {
          ...updated,
          projects: updated.projects.map((proj) => {
            if (proj.root !== resolved) {
              return proj;
            }
            const nextPaths = proj.agentPaths ? { ...proj.agentPaths } : {};
            for (const [agent, paths] of Object.entries(overrides)) {
              nextPaths[agent] = paths;
            }
            return { ...proj, agentPaths: nextPaths };
          }),
        };

        await saveProjects(merged);

        const importedSkills = await discoverProjectSkills(resolved);

        if (isJsonEnabled(options)) {
          printJson({
            ok: true,
            command: "project add",
            data: {
              path: resolved,
              agentPaths: merged.projects.find((p) => p.root === resolved)?.agentPaths ?? {},
              skills: importedSkills,
            },
          });
          return;
        }

        printInfo(`Project registered: ${resolved}`);
        if (importedSkills.length > 0) {
          printInfo(`Discovered ${importedSkills.length} skill(s): ${importedSkills.join(", ")}`);
        }
      } catch (error) {
        handleCommandError(options, "project add", error);
      }
    });

  project
    .command("list")
    .option("--json", "JSON output")
    .action(async (options) => {
      const projectsIndex = await loadProjects();
      const skillIndex = await loadIndex();
      const projectSkills = collectProjectSkills(skillIndex.skills);

      const projects = projectsIndex.projects.map((proj) => ({
        ...proj,
        skills: projectSkills.get(proj.root) ?? [],
      }));

      if (isJsonEnabled(options)) {
        printJson({ ok: true, command: "project list", data: { projects } });
        return;
      }

      printInfo(`Projects: ${projects.length}`);
      for (const entry of projects) {
        const skills = entry.skills ?? [];
        const label = skills.length > 0 ? ` (${skills.length} skills)` : "";
        printInfo(`- ${entry.root}${label}`);
        for (const skillName of skills) {
          printInfo(`  - ${skillName}`);
        }
      }
    });

  project
    .command("inspect")
    .argument("<path>", "Project path")
    .option("--json", "JSON output")
    .action(async (inputPath, options) => {
      const projectsIndex = await loadProjects();
      const skillIndex = await loadIndex();
      const resolved = await resolveProjectPath(inputPath);
      const proj = projectsIndex.projects.find((entry) => entry.root === resolved);

      if (!proj) {
        handleCommandError(
          options,
          "project inspect",
          new Error(`Project not registered: ${resolved}`)
        );
        return;
      }

      const skills = getProjectSkills(skillIndex.skills, resolved);
      const data = {
        root: proj.root,
        agentPaths: proj.agentPaths ?? {},
        skills,
      };

      if (isJsonEnabled(options)) {
        printJson({ ok: true, command: "project inspect", data });
        return;
      }

      printInfo(`Project: ${data.root}`);
      const agentEntries = Object.entries(data.agentPaths);
      if (agentEntries.length === 0) {
        printInfo("Agent paths: default");
      } else {
        printInfo("Agent paths:");
        for (const [agent, paths] of agentEntries) {
          printInfo(`- ${agent}: ${paths.join(", ")}`);
        }
      }
      if (data.skills.length === 0) {
        printInfo("Skills: none");
      } else {
        printInfo("Skills:");
        for (const skillName of data.skills) {
          printInfo(`- ${skillName}`);
        }
      }
    });

  project
    .command("sync")
    .argument("<path>", "Project path")
    .option("--json", "JSON output")
    .action(async (inputPath, options) => {
      const skillIndex = await loadIndex();
      const resolved = await resolveProjectPath(inputPath);
      const skills = getProjectSkills(skillIndex.skills, resolved);
      if (!skills.length) throw new Error(`No skills recorded for project: ${resolved}`);
      const synced: string[] = [];
      const skipped: string[] = [];
      for (const skill of skillIndex.skills) {
        if (!skills.includes(skill.name)) continue;
        const installs = (skill.installs ?? []).filter(
          (i) => isProjectInstall(i) && i.projectRoot === resolved && i.mode !== "external"
        );
        if (skill.disabled || !installs.length) {
          skipped.push(skill.name);
          continue;
        }
        await syncInstalls(skill, await checkInstalls(skill.name, installs));
        await saveIndex(skillIndex);
        synced.push(skill.name);
      }

      if (isJsonEnabled(options)) {
        printJson({
          ok: true,
          command: "project sync",
          data: { root: resolved, skills, synced, skipped },
        });
        return;
      }

      printInfo(`Synced ${synced.length} skill(s) for ${resolved} (${skipped.length} skipped)`);
    });
}
