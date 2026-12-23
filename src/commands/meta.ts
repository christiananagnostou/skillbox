import path from "node:path";
import type { Command } from "commander";
import { handleCommandError } from "../lib/command.js";
import { collect } from "../lib/fs-utils.js";
import { loadIndex, saveIndex, sortIndex, upsertSkill } from "../lib/index.js";
import { isJsonEnabled, printError, printInfo, printJson } from "../lib/output.js";
import { saveJson, treeChecksum } from "../lib/managed-files.js";
import { backupLegacySkill, readSkillMetadata, skillDir, verifySkill } from "../lib/skill-store.js";

export function registerMeta(program: Command): void {
  const meta = program.command("meta", { hidden: true }).description("Edit metadata (deprecated)");

  meta
    .command("set")
    .description("Edit metadata (deprecated). Existing metadata is preserved on update.")
    .argument("<name>", "Skill name")
    .option("--category <category>", "Category", collect)
    .option("--tag <tag>", "Tag", collect)
    .option("--namespace <namespace>", "Namespace")
    .option("--json", "JSON output")
    .action(async (name, options) => {
      try {
        const index = await loadIndex();
        const skill = index.skills.find((entry) => entry.name === name);
        if (!skill) throw new Error(`Skill not found: ${name}`);
        const checksum = await verifySkill(skill);
        const backup = await backupLegacySkill(skill, checksum);
        const metadata = await readSkillMetadata(name);
        const categories = options.category ?? metadata.categories ?? [];
        const tags = options.tag ?? metadata.tags ?? [];
        const namespace = options.namespace ?? metadata.namespace;

        const nextMetadata = {
          ...metadata,
          categories: categories.length > 0 ? categories : undefined,
          tags: tags.length > 0 ? tags : undefined,
          namespace,
        };

        await saveJson(path.join(skillDir(name), "skill.json"), nextMetadata);
        const updated = upsertSkill(index, {
          name,
          treeChecksum: await treeChecksum(skillDir(name)),
          source: metadata.source,
          checksum: metadata.checksum,
          updatedAt: metadata.updatedAt,
          categories: nextMetadata.categories,
          tags: nextMetadata.tags,
          namespace: nextMetadata.namespace,
        });
        await saveIndex(sortIndex(updated));

        if (isJsonEnabled(options)) {
          printJson({
            ok: true,
            command: "meta set",
            data: {
              name,
              deprecated: true,
              backup,
              categories: nextMetadata.categories ?? [],
              tags: nextMetadata.tags ?? [],
              namespace: nextMetadata.namespace ?? null,
            },
          });
          return;
        }

        printError("Warning: meta set is deprecated. Existing metadata is preserved on update.");
        if (backup) printInfo(`Saved legacy files to ${backup}`);
        printInfo(`Updated metadata for ${name}`);
      } catch (error) {
        handleCommandError(options, "meta set", error);
      }
    });
}
