import type { Command } from "commander";

import { getErrorMessage, handleCommandError } from "../lib/command.js";
import { loadIndex, saveIndex, sortIndex } from "../lib/index.js";
import { collectProjectSkills, formatInstallTarget, isProjectInstall } from "../lib/installs.js";
import {
  isJsonEnabled,
  printDiff,
  printFailure,
  printInfo,
  printJson,
  printSkipped,
  printSuccess,
  startSpinner,
  stopSpinner,
} from "../lib/output.js";
import { resolveProjectPath } from "../lib/project-root.js";
import { createTreeLoader, writeRepoExtras } from "../lib/repo-skills.js";
import { checkPrevious, discardPrevious, previousVersion } from "../lib/rollback.js";
import { buildMetadata, parseSkillMarkdown } from "../lib/skill-parser.js";
import { backupLegacySkill, storeSkill } from "../lib/skill-store.js";
import { groupAndSort, sortByName } from "../lib/source-grouping.js";
import { planUpdate, type FileChanges } from "../lib/status-check.js";
import { checkInstalls, syncInstalls } from "../lib/sync.js";
import type { IndexedSkill, SkillInstall } from "../lib/types.js";

type UpdateResult = {
  name: string;
  source: string;
  status: "updated" | "would-update" | "unchanged" | "failed" | "skipped";
  changes?: FileChanges;
  targets?: SkillInstall[];
  location?: string;
  revision?: string;
  diff?: string;
  error?: string;
  backup?: string;
  rollbackAvailable?: boolean;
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

function describeSource({ source }: IndexedSkill): string {
  if (source.type === "url") {
    const url = new URL(source.url ?? "");
    return url.origin + url.pathname;
  }
  return `${source.repo}@${source.ref ?? "main"}${source.path ? "/" + source.path : ""}`;
}

async function updateSkill(
  skill: IndexedSkill,
  projectRoot: string | null,
  dryRun: boolean,
  loadTree: ReturnType<typeof createTreeLoader>,
  showDiff: boolean
): Promise<UpdateResult> {
  const { name } = skill;
  const selected = (install: SkillInstall) =>
    !projectRoot || (isProjectInstall(install) && install.projectRoot === projectRoot);
  const installs = skill.installs ?? [];
  const checked = await checkInstalls(name, installs.filter(selected));
  const { previous, files, markdown, changes, outdated, source, diff } = await planUpdate(
    skill,
    loadTree,
    showDiff
  );
  const parsed = parseSkillMarkdown(markdown);
  if (!parsed.description) throw new Error(`Skill ${name} is missing a description after update.`);

  // Copies can fall behind after a project-scoped update. A missing target also needs a sync.
  const targets = checked
    .filter(
      ({ install, current, legacyAlias }) =>
        (outdated && current === "symlink") ||
        (!legacyAlias &&
          (outdated ||
            current === "missing" ||
            (current === "copy" && install.copyChecksum !== previous)))
    )
    .map(({ install }) => install);
  if (outdated && projectRoot) {
    // A change to the shared store is immediately visible to links outside the selected project.
    const otherLinks = installs.filter(
      (install) => !selected(install) && (!install.mode || install.mode === "symlink")
    );
    const shared = await checkInstalls(name, otherLinks);
    for (const { install, current } of shared) {
      if (current === "symlink") targets.push(install);
    }
  }
  const result = {
    name,
    source: source.type,
    changes,
    targets,
    location: describeSource(skill),
    revision: source.revision,
    diff,
  };
  if (!outdated && !targets.length) return { ...result, status: "unchanged" };
  if (outdated) await checkPrevious(name, skill.previous);
  if (dryRun) return { ...result, status: "would-update" };

  let backup: string | undefined;
  if (outdated) {
    const metadata = {
      ...buildMetadata(parsed, source, name),
      namespace: skill.namespace,
      categories: skill.categories,
      tags: skill.tags,
    };
    backup = await backupLegacySkill(skill, previous);
    const updated = await storeSkill(
      metadata,
      markdown,
      source.type === "git" ? (dir) => writeRepoExtras(source, dir, files) : undefined,
      previous
    );
    skill.previous = previousVersion(skill, previous);
    Object.assign(skill, updated);
  }
  await syncInstalls(skill, checked);
  skill.lastSync = new Date().toISOString();
  return { ...result, status: "updated", backup, rollbackAvailable: Boolean(skill.previous) };
}

function printUpdate(result: UpdateResult, dryRun: boolean): void {
  if (result.status === "unchanged") {
    printSkipped(result.name, "unchanged");
    if (dryRun && result.revision) printInfo(`    Commit    ${result.revision}`);
    return;
  }
  printSuccess(result.name, dryRun ? "would update" : "updated");
  if (dryRun) {
    printInfo(`    Source    ${result.location}`);
    if (result.revision) printInfo(`    Commit    ${result.revision}`);
    for (const target of result.targets ?? []) {
      printInfo(`    Target    ${formatInstallTarget(target)}  ${target.path}`);
    }
  }
  if (result.changes) {
    for (const [label, files] of Object.entries(result.changes)) {
      for (const file of files) printInfo(`    ${label.padEnd(10)}${file}`);
    }
  }
  if (result.diff) printDiff(result.diff);
  if (result.rollbackAvailable) printInfo(`    Undo with skillbox rollback ${result.name}`);
  if (result.backup) printInfo(`    Legacy files saved to ${result.backup}`);
}

export function registerUpdate(program: Command): void {
  program
    .command("update")
    .summary("Preview or update one skill, or use --all")
    .description("Supply a name or --all. Preview the files and destinations with --dry-run.")
    .argument("[name]", "Skill to update across linked agents and projects")
    .option("--all", "Update all enabled remote skills")
    .option("--diff", "Preview one skill with a unified text diff. Implies --dry-run")
    .option("--revision <sha>", "Use a reviewed GitHub commit for this update")
    .option("--dry-run", "Show changes without writing files or refreshing installs")
    .option("--project <path>", "Select skills and copies in this project. Linked files are shared")
    .option("--json", "JSON output")
    .action(async (name, options) => {
      try {
        if (name === "" || (name !== undefined) === Boolean(options.all)) {
          throw new Error("Specify one skill name or --all. Use --dry-run to preview changes.");
        }
        const index = await loadIndex();
        const projectRoot =
          options.project !== undefined
            ? await resolveProjectPath(options.project, [
                ...collectProjectSkills(index.skills).keys(),
              ])
            : null;
        const targets = index.skills.filter(
          (skill) =>
            (options.all || name === skill.name) &&
            (!projectRoot ||
              skill.installs?.some((i) => isProjectInstall(i) && i.projectRoot === projectRoot))
        );
        if (name && !targets.length) throw new Error(`Skill not found: ${name}`);

        if (options.all && (options.diff || options.revision !== undefined))
          throw new Error("Select one skill with --diff or --revision.");
        if (options.revision !== undefined && targets[0]?.source.type !== "git")
          throw new Error("--revision requires a GitHub source.");
        const dryRun = Boolean(options.dryRun || options.diff);
        const results: UpdateResult[] = [];
        const human = !isJsonEnabled(options);
        const loadTree = createTreeLoader(options.revision);
        if (human && targets.length) {
          printInfo(
            `${dryRun ? "Previewing" : "Updating"} ${targets.length} skill${targets.length === 1 ? "" : "s"}...\n`
          );
        }

        for (const [i, skill] of targets.entries()) {
          const source = skill.source.type;
          if (source === "local" || skill.disabled) {
            results.push({ name: skill.name, source, status: "skipped" });
            if (human) printSkipped(skill.name, skill.disabled ? "disabled" : "skipped");
            continue;
          }
          if (human) startSpinner(`${skill.name} (${i + 1}/${targets.length})`);
          const prior = skill.previous;
          const before = JSON.stringify(skill);
          try {
            const result = await updateSkill(
              skill,
              projectRoot,
              dryRun,
              loadTree,
              Boolean(options.diff)
            );
            results.push(result);
            if (human) printUpdate(result, dryRun);
          } catch (error) {
            const message = getErrorMessage(error);
            results.push({ name: skill.name, source, status: "failed", error: message });
            if (human) printFailure(skill.name, message);
          }
          // Save each completed replacement, even if a subsequent copy failed.
          if (!dryRun && before !== JSON.stringify(skill)) {
            await saveIndex(sortIndex(index));
            if (prior && prior !== skill.previous) await discardPrevious(skill.name, prior);
          }
        }
        stopSpinner();

        const count = (status: UpdateResult["status"]) =>
          results.filter((r) => r.status === status).length;
        const data = {
          name: name ?? null,
          project: projectRoot,
          dryRun,
          total: results.length,
          updated: count("updated"),
          wouldUpdate: count("would-update"),
          unchanged: count("unchanged"),
          failed: count("failed"),
          skipped: count("skipped"),
          results,
          bySource: groupBySource(results),
        };
        if (data.failed) {
          handleCommandError(
            options,
            "update",
            new Error(`Failed to ${dryRun ? "preview" : "update"} ${data.failed} skill(s).`),
            data
          );
        } else if (!human) printJson({ ok: true, command: "update", data });
        if (!human) return;

        if (dryRun) printInfo(`\n${data.wouldUpdate} would update. No changes made.`);
        else if (!results.length) printInfo("No skills to update.");
        else if (data.skipped === results.length) printInfo("No trackable skills to update.");
        else
          printInfo(
            `\n${data.updated} updated, ${data.unchanged} unchanged, ${data.skipped} skipped, ${data.failed} failed.`
          );
      } catch (error) {
        handleCommandError(options, "update", error);
      }
    });
}
