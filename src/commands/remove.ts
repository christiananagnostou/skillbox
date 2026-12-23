import type { Command } from "commander";
import { resolveProjectPath } from "../lib/project-root.js";
import { handleCommandError } from "../lib/command.js";
import { loadIndex, saveIndex, sortIndex } from "../lib/index.js";
import { isProjectInstall } from "../lib/installs.js";
import { isJsonEnabled, printInfo, printJson } from "../lib/output.js";
import { inspectPath, removeDirectory } from "../lib/managed-files.js";
import { backupLegacySkill, checkStore, skillDir, verifySkill } from "../lib/skill-store.js";
import { checkPrevious, discardPrevious } from "../lib/rollback.js";
import { removeInstalls } from "../lib/sync.js";
import type { SkillInstall } from "../lib/types.js";

function groupInstallsByScope(installs: SkillInstall[]): Map<string, SkillInstall[]> {
  const groups = new Map<string, SkillInstall[]>();

  for (const install of installs) {
    const key = isProjectInstall(install) ? `project:${install.projectRoot}` : "user";
    const existing = groups.get(key) ?? [];
    existing.push(install);
    groups.set(key, existing);
  }

  return groups;
}

function printRemovedInstalls(installs: SkillInstall[]): void {
  const groups = groupInstallsByScope(installs);

  // Sort: user scope first, then projects
  const sortedKeys = Array.from(groups.keys()).sort((a, b) => {
    if (a === "user") return -1;
    if (b === "user") return 1;
    return a.localeCompare(b);
  });

  for (const key of sortedKeys) {
    const groupInstalls = groups.get(key) ?? [];
    const label = key === "user" ? "user" : key.replace("project:", "project: ");

    for (const install of groupInstalls) {
      printInfo(`  ✓ ${label}/${install.agent}`);
    }
  }
}

export function registerRemove(program: Command): void {
  program
    .command("remove")
    .description("Delete a stored skill and its managed installs")
    .argument("<name>", "Skill name")
    .option("--project <path>", "Only remove installs for a project")
    .option("--json", "JSON output")
    .action(async (name, options) => {
      try {
        const index = await loadIndex();
        const skill = index.skills.find((entry) => entry.name === name);

        if (!skill) {
          throw new Error(`Skill not found: ${name}`);
        }

        const projectRoot = options.project
          ? await resolveProjectPath(
              options.project,
              skill.installs?.filter(isProjectInstall).map((i) => i.projectRoot)
            )
          : null;
        const installs = skill.installs ?? [];

        const matchesProject = (install: (typeof installs)[number]): boolean =>
          isProjectInstall(install) && install.projectRoot === projectRoot;

        const toRemove = projectRoot ? installs.filter(matchesProject) : installs;

        if (projectRoot && toRemove.length === 0) {
          throw new Error(`No installs found for ${name} in ${projectRoot}.`);
        }

        const managed = toRemove.filter((install) => install.mode !== "external");
        const preserved = toRemove.filter((install) => install.mode === "external");
        await checkStore();
        const checksum =
          !projectRoot && (await inspectPath(skillDir(name)))
            ? await verifySkill(skill)
            : undefined;
        if (!projectRoot) await checkPrevious(name, skill.previous);
        const backup = checksum ? await backupLegacySkill(skill, checksum) : undefined;
        const removedPaths = await removeInstalls(name, managed);
        const removed = managed.filter((install) => removedPaths.includes(install.path));
        let removedCanonical = false;
        if (projectRoot) {
          const remaining = installs.filter((install) => !matchesProject(install));
          index.skills = index.skills.map((entry) =>
            entry.name === name
              ? { ...entry, installs: remaining.length > 0 ? remaining : undefined }
              : entry
          );
        } else {
          index.skills = index.skills.filter((entry) => entry.name !== name);
          if (checksum) {
            await removeDirectory(skillDir(name), checksum);
            removedCanonical = true;
          }
        }

        await saveIndex(sortIndex(index));
        if (!projectRoot && skill.previous) await discardPrevious(name, skill.previous);

        if (isJsonEnabled(options)) {
          printJson({
            ok: true,
            command: "remove",
            data: {
              name,
              project: projectRoot,
              removed,
              preserved,
              removedCanonical,
              backup,
            },
          });
          return;
        }

        printInfo(`Skill Removal: ${name}`);

        if (backup) printInfo(`Saved legacy files to ${backup}`);
        if (preserved.length) printInfo("Left external directories untouched.");
        if (removed.length > 0) {
          printInfo("");
          printInfo("Removed from:");
          printRemovedInstalls(removed);
        }
      } catch (error) {
        handleCommandError(options, "remove", error);
      }
    });
}
