import type { Command } from "commander";
import { resolveProjectPath } from "../lib/project-root.js";
import { handleCommandError } from "../lib/command.js";
import { loadIndex, saveIndex, sortIndex } from "../lib/index.js";
import { collectProjectSkills, isProjectInstall } from "../lib/installs.js";
import {
  isJsonEnabled,
  printFailure,
  printInfo,
  printJson,
  printSkipped,
  printSuccess,
  startSpinner,
  stopSpinner,
} from "../lib/output.js";
import { fetchSourceMarkdown, writeRepoExtras } from "../lib/repo-skills.js";
import { buildMetadata, parseSkillMarkdown } from "../lib/skill-parser.js";
import { backupLegacySkill, verifySkill, storeSkill } from "../lib/skill-store.js";
import { groupAndSort, sortByName } from "../lib/source-grouping.js";
import { checkInstalls, syncInstalls } from "../lib/sync.js";
import type { IndexedSkill } from "../lib/types.js";

type UpdateResult = {
  name: string;
  source: string;
  status: "updated" | "failed" | "skipped";
  error?: string;
  backup?: string;
};

type SourceGroup = {
  source: string;
  results: UpdateResult[];
  updatedCount: number;
  failedCount: number;
};

// Sort sources: url first, then git (trackable sources first)
const UPDATE_SOURCE_ORDER = ["url", "git", "local"];

function groupBySource(results: UpdateResult[]): SourceGroup[] {
  const grouped = groupAndSort(results, (r) => r.source, UPDATE_SOURCE_ORDER, sortByName);

  return grouped.map(({ key, items }) => ({
    source: key,
    results: items,
    updatedCount: items.filter((r) => r.status === "updated").length,
    failedCount: items.filter((r) => r.status === "failed").length,
  }));
}

async function updateSkill(
  skill: IndexedSkill,
  projectRoot: string | null
): Promise<string | undefined> {
  const installs = (skill.installs ?? []).filter(
    (install) => !projectRoot || (isProjectInstall(install) && install.projectRoot === projectRoot)
  );
  const checked = await checkInstalls(skill.name, installs);
  const previous = await verifySkill(skill);
  const { source, name } = skill;
  const markdown = await fetchSourceMarkdown(source);
  const parsed = parseSkillMarkdown(markdown);
  if (!parsed.description) throw new Error(`Skill ${name} is missing a description after update.`);
  const metadata = {
    ...buildMetadata(parsed, source, name),
    namespace: skill.namespace,
    categories: skill.categories,
    tags: skill.tags,
  };
  const backup = await backupLegacySkill(skill, previous);
  const updated = await storeSkill(
    metadata,
    markdown,
    source.type === "git" ? (dir) => writeRepoExtras(source, dir) : undefined,
    previous
  );
  Object.assign(skill, updated);
  await syncInstalls(skill, checked);
  skill.lastSync = new Date().toISOString();
  return backup;
}

export function registerUpdate(program: Command): void {
  program
    .command("update")
    .summary("Update one skill or all enabled remote skills")
    .description(
      "Refresh a skill and its files. Omitting the name updates all enabled remote skills"
    )
    .argument("[name]", "Skill to update across linked agents and projects")
    .option("--project <path>", "Select skills and copies in this project. Linked files are shared")
    .option("--json", "JSON output")
    .action(async (name, options) => {
      try {
        const index = await loadIndex();
        const projectRoot = options.project
          ? await resolveProjectPath(options.project, [
              ...collectProjectSkills(index.skills).keys(),
            ])
          : null;
        const targets = index.skills.filter(
          (skill) =>
            (!name || name === skill.name) &&
            (!projectRoot ||
              skill.installs?.some((i) => isProjectInstall(i) && i.projectRoot === projectRoot))
        );

        if (name && targets.length === 0) {
          throw new Error(`Skill not found: ${name}`);
        }

        const results: UpdateResult[] = [];
        const showProgress = !isJsonEnabled(options);

        if (showProgress && targets.length > 0) {
          printInfo(`Updating ${targets.length} skill${targets.length === 1 ? "" : "s"}...\n`);
        }

        const total = targets.length;
        for (let i = 0; i < targets.length; i++) {
          const skill = targets[i];
          const progress = `(${i + 1}/${total})`;

          const source = skill.source.type;
          if (source === "local" || skill.disabled) {
            results.push({ name: skill.name, source, status: "skipped" });
            if (showProgress) printSkipped(skill.name, skill.disabled ? "disabled" : "skipped");
            continue;
          }
          if (showProgress) startSpinner(`${skill.name} ${progress}`);
          try {
            const backup = await updateSkill(skill, projectRoot);
            results.push({ name: skill.name, source, status: "updated", backup });
            if (showProgress)
              printSuccess(skill.name, backup ? `legacy files saved to ${backup}` : undefined);
          } catch (error) {
            const message = error instanceof Error ? error.message : "Unknown update error";
            results.push({ name: skill.name, source, status: "failed", error: message });
            if (showProgress) printFailure(skill.name, message);
          }
        }

        if (showProgress) {
          stopSpinner();
        }

        await saveIndex(sortIndex(index));

        const sourceGroups = groupBySource(results);
        const totalUpdated = results.filter((r) => r.status === "updated").length;
        const totalFailed = results.filter((r) => r.status === "failed").length;
        const totalSkipped = results.filter((r) => r.status === "skipped").length;
        const totalTrackable = results.length - totalSkipped;

        const data = {
          name: name ?? null,
          project: projectRoot,
          total: results.length,
          updated: totalUpdated,
          failed: totalFailed,
          skipped: totalSkipped,
          results,
          bySource: sourceGroups,
        };
        if (totalFailed) {
          handleCommandError(
            options,
            "update",
            new Error(`Failed to update ${totalFailed} skill(s).`),
            data
          );
        } else if (isJsonEnabled(options)) printJson({ ok: true, command: "update", data });
        if (isJsonEnabled(options)) return;

        if (results.length === 0) {
          printInfo("No skills to update.");
          return;
        }

        // Summary line
        if (totalFailed > 0) {
          printInfo(
            `\nUpdated ${totalUpdated} of ${totalTrackable} trackable skill${totalTrackable === 1 ? "" : "s"} (${totalFailed} failed).`
          );
        } else if (totalUpdated > 0) {
          printInfo(
            `\nUpdated ${totalUpdated} of ${totalTrackable} trackable skill${totalTrackable === 1 ? "" : "s"}.`
          );
        } else if (totalSkipped > 0 && totalTrackable === 0) {
          printInfo("\nNo trackable skills to update.");
        }
      } catch (error) {
        handleCommandError(options, "update", error);
      }
    });
}
