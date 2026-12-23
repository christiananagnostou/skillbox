import type { Command } from "commander";
import { addSkill, previewAdd, printAddPreview } from "../lib/add-skill.js";
import { handleCommandError } from "../lib/command.js";
import { fetchText } from "../lib/fetcher.js";
import { collect } from "../lib/fs-utils.js";
import { loadIndex } from "../lib/index.js";
import { isJsonEnabled, printInfo, printJson, printSuccess, startSpinner } from "../lib/output.js";
import { buildMetadata, inferNameFromUrl, parseSkillMarkdown } from "../lib/skill-parser.js";
import { handleRepoInstall, isRepoUrl } from "./add-repo.js";

export function registerAdd(program: Command): void {
  program
    .command("add")
    .summary("Install from GitHub or a SKILL.md URL")
    .description("Install from GitHub or a SKILL.md URL. Use --list to see repository skills first")
    .argument("<url>", "GitHub owner/repo, repository URL, or direct SKILL.md URL")
    .option("--name <name>", "Override skill name")
    .option("--global", "Install to user scope")
    .option("--agents <list>", "Comma-separated agents (defaults to configured agents)")
    .option("--skill <skill>", "Select a repository skill by name (repeatable)", collect)
    .option("--all", "Install all skills in the repository")
    .option("--dry-run", "Preview files and install targets without writing")
    .option(
      "--revision <sha>",
      "Install a reviewed GitHub commit while tracking the original source"
    )
    .option("--list", "List repository skill names without installing")
    .option("--json", "JSON output")
    .action(async (url, options) => {
      try {
        if ([options.list, options.skill, options.all].filter(Boolean).length > 1) {
          throw new Error("Choose one of --list, --skill, or --all.");
        }
        if (options.list && options.dryRun) throw new Error("Choose --list or --dry-run.");
        if (options.revision !== undefined && !isRepoUrl(url))
          throw new Error("--revision requires a GitHub repository.");
        if (options.list || options.skill || options.all || isRepoUrl(url)) {
          await handleRepoInstall(url, options);
          return;
        }

        const showProgress = !options.dryRun && !isJsonEnabled(options);
        const inferred = inferNameFromUrl(url);
        const displayName = options.name ?? inferred ?? "skill";

        if (showProgress) {
          startSpinner(`Adding ${displayName}`);
        }

        const skillMarkdown = await fetchText(url);
        const parsed = parseSkillMarkdown(skillMarkdown);
        const skillName = options.name ?? inferred ?? parsed.name;

        if (!skillName) {
          throw new Error("Unable to infer skill name. Use --name to specify it.");
        }

        if (!parsed.name && !options.name) {
          throw new Error("Skill frontmatter missing name. Provide --name to continue.");
        }

        if (!parsed.description) {
          throw new Error("Skill frontmatter missing description. Check the SKILL.md source.");
        }

        const metadata = buildMetadata(parsed, { type: "url", url }, skillName);

        const index = await loadIndex();
        if (options.dryRun) {
          const preview = await previewAdd(index, metadata, options);
          if (options.json)
            printJson({
              ok: true,
              command: "add",
              data: { dryRun: true, plans: [preview], failed: [] },
            });
          else {
            printAddPreview(preview);
            printInfo("No changes made.");
          }
          return;
        }
        const installs = await addSkill(index, metadata, skillMarkdown, options);

        if (isJsonEnabled(options)) {
          printJson({
            ok: true,
            command: "add",
            data: {
              name: skillName,
              source: { type: "url", url },
              scope: installs[0].scope,
              installs,
            },
          });
          return;
        }

        printSuccess(skillName);
        printInfo(`\nAdded skill from ${url}.`);
      } catch (error) {
        handleCommandError(options, "add", error);
      }
    });
}
