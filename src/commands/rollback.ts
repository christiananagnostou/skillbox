import type { Command } from "commander";

import { handleCommandError } from "../lib/command.js";
import { formatInstallTarget } from "../lib/installs.js";
import { loadIndex, saveIndex, sortIndex } from "../lib/index.js";
import { isJsonEnabled, printInfo, printJson } from "../lib/output.js";
import { checkPrevious, discardPrevious, restorePrevious } from "../lib/rollback.js";
import { verifySkill } from "../lib/skill-store.js";
import { checkInstalls, syncInstalls } from "../lib/sync.js";

export function registerRollback(program: Command): void {
  program
    .command("rollback")
    .description("Restore the previous local version across all managed targets")
    .argument("<name>", "Skill to restore")
    .option("--dry-run", "Check the saved version and list affected installs without writing")
    .option("--json", "JSON output")
    .action(async (name, options) => {
      try {
        const index = await loadIndex();
        const skill = index.skills.find((entry) => entry.name === name);
        if (!skill) throw new Error(`Skill not found: ${name}`);
        const previous = skill.previous;
        const directory = await checkPrevious(name, previous);
        if (!previous || !directory) throw new Error(`No previous version saved for ${name}.`);
        const current = await verifySkill(skill);
        const targets = skill.disabled
          ? []
          : (skill.installs ?? []).filter((i) => i.mode !== "external");
        const checked = await checkInstalls(name, targets);
        const dryRun = Boolean(options.dryRun);
        if (!dryRun) {
          await restorePrevious(skill, previous, directory, current);
          // Preserve the snapshot for a retry if refreshing a copy fails partway through.
          try {
            if (checked.length) await syncInstalls(skill, checked);
            skill.lastSync = new Date().toISOString();
            delete skill.previous;
          } finally {
            await saveIndex(sortIndex(index));
          }
          await discardPrevious(name, previous);
        }
        const data = {
          name,
          dryRun,
          restored: !dryRun,
          updatedAt: previous.updatedAt,
          revision: previous.revision,
          targets,
          disabled: Boolean(skill.disabled),
        };
        if (isJsonEnabled(options)) {
          printJson({ ok: true, command: "rollback", data });
          return;
        }
        printInfo(
          `${dryRun ? "Would restore" : "Restored"} ${name} to ${previous.revision ?? previous.updatedAt}${skill.disabled ? " [disabled]" : ""}`
        );
        for (const target of targets) printInfo(`  ${formatInstallTarget(target)}  ${target.path}`);
        if (dryRun) printInfo("No changes made.");
      } catch (error) {
        handleCommandError(options, "rollback", error);
      }
    });
}
