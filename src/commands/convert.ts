import type { Command } from "commander";
import fs from "node:fs/promises";
import path from "node:path";
import { handleCommandError } from "../lib/command.js";
import { fetchText } from "../lib/fetcher.js";
import { isJsonEnabled, printInfo, printJson } from "../lib/output.js";
import { assertSkillName } from "../lib/paths.js";
import { inferNameFromUrl } from "../lib/skill-parser.js";

export function registerConvert(program: Command): void {
  program
    .command("convert")
    .description("Create a skill draft from a URL")
    .argument("<url>", "Source URL to convert")
    .option("--name <name>", "Override skill name")
    .option("--output <dir>", "Output directory")
    .option("--agent", "Print instructions for an agent to refine the draft")
    .option("--json", "JSON output")
    .action(async (url, options) => {
      try {
        const sourceText = await fetchText(url);
        const inferred = inferNameFromUrl(url);
        const skillName = options.name ?? inferred;

        if (!skillName) {
          throw new Error("Unable to infer skill name. Use --name to specify it.");
        }

        assertSkillName(skillName);
        const outputDir = options.output
          ? path.resolve(options.output)
          : path.join(process.cwd(), "skillbox-convert", skillName);

        const description = "Draft skill generated from source content.";
        const draftMarkdown = `---
name: ${skillName}
description: ${description}
---

# ${skillName}

## Source
- See source.txt for the raw content.

## When to use
- TODO

## Instructions
- TODO
`;

        const metadata = {
          name: skillName,
          version: "0.1.0",
          description,
          entry: "SKILL.md",
          source: { type: "url", url },
          checksum: "draft",
          updatedAt: new Date().toISOString(),
        };

        await fs.mkdir(path.dirname(outputDir), { recursive: true });
        await fs.mkdir(outputDir);
        await fs.writeFile(path.join(outputDir, "source.txt"), sourceText, { flag: "wx" });
        await fs.writeFile(path.join(outputDir, "SKILL.md"), draftMarkdown, { flag: "wx" });
        await fs.writeFile(
          path.join(outputDir, "skill.json"),
          `${JSON.stringify(metadata, null, 2)}\n`,
          { flag: "wx" }
        );

        if (isJsonEnabled(options)) {
          printJson({
            ok: true,
            command: "convert",
            data: {
              url,
              name: skillName,
              outputDir,
              agent: Boolean(options.agent),
              sourceLength: sourceText.length,
            },
          });
          return;
        }

        printInfo(`Draft created: ${outputDir}`);
        if (options.agent) {
          printInfo("Agent mode enabled. Use the source.txt content to refine SKILL.md.");
        }
      } catch (error) {
        handleCommandError(options, "convert", error);
      }
    });
}
