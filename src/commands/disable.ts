import type { Command } from "commander";
import { handleCommandError } from "../lib/command.js";
import { loadIndex, saveIndex, sortIndex } from "../lib/index.js";
import { isJsonEnabled, printInfo, printJson } from "../lib/output.js";
import { removeInstalls } from "../lib/sync.js";

export function registerDisable(program: Command): void {
  program
    .command("disable")
    .description("Uninstall from agents and keep the stored skill")
    .argument("<name>", "Skill name")
    .option("--json", "JSON output")
    .action(async (name, options) => {
      try {
        const index = await loadIndex();
        const skill = index.skills.find((s) => s.name === name);

        if (!skill) {
          throw new Error(`Skill not found: ${name}`);
        }

        if (skill.disabled) {
          throw new Error(`Skill already disabled: ${name}`);
        }

        const installs = skill.installs ?? [];
        const removed = await removeInstalls(name, installs);

        skill.disabled = true;
        await saveIndex(sortIndex(index));

        if (isJsonEnabled(options)) {
          printJson({
            ok: true,
            command: "disable",
            data: {
              name,
              removedPaths: removed,
              installs: installs.length,
            },
          });
          return;
        }

        printInfo(`Disabled: ${name}`);
        if (removed.length > 0) {
          printInfo(`Removed from ${removed.length} install path(s)`);
        }
      } catch (error) {
        handleCommandError(options, "disable", error);
      }
    });
}
