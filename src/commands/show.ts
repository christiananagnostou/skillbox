import fs from "node:fs/promises";
import path from "node:path";
import { styleText } from "node:util";

import type { Command } from "commander";

import { handleCommandError } from "../lib/command.js";
import { loadIndex } from "../lib/index.js";
import { formatInstallTarget } from "../lib/installs.js";
import { isJsonEnabled, printInfo, printJson } from "../lib/output.js";
import { readSkillDirEntries, readSkillMetadata, skillDir } from "../lib/skill-store.js";
import type { SkillSource } from "../lib/types.js";

export function registerShow(program: Command): void {
  program
    .command("show")
    .description("Inspect a skill’s source, targets, and instructions")
    .argument("<name>", "Skill name")
    .option("--json", "JSON output")
    .action(async (name, options) => {
      try {
        const index = await loadIndex();
        const indexed = index.skills.find((s) => s.name === name);

        if (!indexed) {
          throw new Error(`Skill not found: ${name}`);
        }

        const dir = skillDir(name);
        const skillMdPath = path.join(dir, "SKILL.md");

        let content: string;
        try {
          content = await fs.readFile(skillMdPath, "utf8");
        } catch {
          throw new Error(`Skill files missing for: ${name}`);
        }

        const metadata = await readSkillMetadata(name);
        const { subcommands, extraFiles } = await readSkillDirEntries(dir);

        if (isJsonEnabled(options)) {
          printJson({
            ok: true,
            command: "show",
            data: {
              name,
              description: metadata.description,
              source: indexed.source,
              disabled: indexed.disabled,
              checksum: indexed.checksum,
              updatedAt: indexed.updatedAt,
              previous: indexed.previous,
              installs: indexed.installs ?? [],
              subcommands,
              extraFiles,
              content,
            },
          });
          return;
        }

        // Header
        printInfo(styleText("bold", indexed.disabled ? `${name} [disabled]` : name));
        if (metadata.description) {
          printInfo(styleText("dim", metadata.description));
        }
        printInfo("");

        // Metadata
        printInfo(`Source: ${formatSource(indexed.source)}`);
        if (indexed.source.revision) printInfo(`Commit: ${indexed.source.revision}`);
        printInfo(`Updated: ${indexed.updatedAt}`);

        if (indexed.previous)
          printInfo(
            `Previous: ${indexed.previous.revision ?? indexed.previous.updatedAt} (skillbox rollback ${name})`
          );

        // Installs
        const installs = indexed.installs ?? [];
        if (installs.length > 0) {
          printInfo("");
          const label = indexed.disabled ? "Saved targets" : "Recorded targets";
          printInfo(`${label} (${installs.length})`);
          for (const install of installs) {
            printInfo(`  ${formatInstallTarget(install)}  ${install.path}`);
          }
        }

        const files = [...subcommands.map((entry) => `${entry}.md`), ...extraFiles].sort();
        if (files.length > 0) {
          printInfo("");
          printInfo(`Supporting files and folders (${files.length})`);
          for (const file of files) printInfo(`  ${file}`);
        }

        // Content
        printInfo("");
        printInfo(styleText("dim", "─".repeat(40)));
        printInfo(content.trim());
      } catch (error) {
        handleCommandError(options, "show", error);
      }
    });
}

function formatSource(source: SkillSource): string {
  if (source.type === "url" && source.url) return source.url;
  if (source.type === "git" && source.repo) {
    const repo = `${source.repo}@${source.ref ?? "main"}`;
    return source.path ? `${repo} (${source.path})` : repo;
  }
  return source.type;
}
