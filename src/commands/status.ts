import type { Command } from "commander";
import { handleCommandError } from "../lib/command.js";
import { loadIndex, saveIndex } from "../lib/index.js";
import { isJsonEnabled, printInfo, printJson } from "../lib/output.js";
import { createTreeLoader } from "../lib/repo-skills.js";
import { checkSkillStatus, type SkillStatus } from "../lib/status-check.js";
import { groupAndSort, sortByName } from "../lib/source-grouping.js";

type SourceGroup = {
  source: string;
  skills: SkillStatus[];
  trackable: boolean;
  outdatedCount: number;
  upToDateCount: number;
};

// Sort sources: url first, then git, then local (for status command - trackable first)
const STATUS_SOURCE_ORDER = ["url", "git", "local"];

function groupBySource(statuses: SkillStatus[]): SourceGroup[] {
  const grouped = groupAndSort(statuses, (s) => s.source, STATUS_SOURCE_ORDER, sortByName);

  return grouped.map(({ key, items }) => {
    const trackable = items.some((s) => s.trackable);
    const outdatedCount = items.filter((s) => s.outdated).length;
    const upToDateCount = items.filter((s) => isCurrent(s)).length;

    return {
      source: key,
      skills: items,
      trackable,
      outdatedCount,
      upToDateCount,
    };
  });
}

function isCurrent(s: SkillStatus): boolean {
  return s.trackable && !s.outdated && !s.error && !s.installIssues.length;
}

function printSummary(statuses: SkillStatus[], current: number): void {
  const count = (test: (s: SkillStatus) => boolean) => statuses.filter(test).length;
  const parts = [`${current} current`];
  const totals: [string, number][] = [
    ["outdated", count((s) => s.outdated)],
    ["local", count((s) => !s.trackable)],
    ["missing", count((s) => s.installIssues.some((i) => i.state === "missing"))],
    ["stale", count((s) => s.installIssues.some((i) => i.state === "stale"))],
    [
      "locally modified",
      count(
        (s) => Boolean(s.locallyModified) || s.installIssues.some((i) => i.state === "modified")
      ),
    ],
    ["conflicts", count((s) => s.installIssues.some((i) => i.state === "conflict"))],
    ["failed checks", count((s) => Boolean(s.error) && !s.locallyModified)],
  ];
  for (const [label, total] of totals) if (total) parts.push(`${total} ${label}`);
  printInfo(
    statuses.length ? `Skill Status · ${parts.join(", ")}` : "Skill Status · No skills installed."
  );
  let suggest = false;
  for (const s of statuses) {
    const name = s.disabled ? s.name + " [disabled]" : s.name;
    if (s.error) printInfo(`  ${name}  ${s.error}`);
    else if (s.outdated) printInfo(`  ${name} (outdated)`);
    for (const issue of s.installIssues) printInfo(`  ${name} (${issue.state})  ${issue.path}`);
    if (
      !s.disabled &&
      s.trackable &&
      !s.error &&
      !s.installIssues.some((i) => i.state === "modified" || i.state === "conflict") &&
      (s.outdated || s.installIssues.length)
    )
      suggest = true;
  }
  if (suggest)
    printInfo(
      "Preview files with 'skillbox update <name> --dry-run' or review text with '--diff'."
    );
}

export function registerStatus(program: Command): void {
  program
    .command("status")
    .description("Check for changes to skills and supporting files")
    .option("--json", "JSON output")
    .action(async (options) => {
      try {
        const index = await loadIndex();
        const statuses: SkillStatus[] = [];
        const loadTree = createTreeLoader();

        for (const skill of index.skills) {
          const status = await checkSkillStatus(skill, loadTree);
          statuses.push(status);

          // Update lastChecked for trackable skills
          if (status.trackable && !status.error) {
            skill.lastChecked = new Date().toISOString();
          }
        }

        await saveIndex(index);

        const sourceGroups = groupBySource(statuses);
        const totalOutdated = statuses.filter((s) => s.outdated).length;
        const totalTrackable = statuses.filter((s) => s.trackable).length;
        const totalUpToDate = statuses.filter((s) => isCurrent(s)).length;

        const failed = statuses.filter((status) => status.error).length;
        const data = {
          total: statuses.length,
          outdated: totalOutdated,
          upToDate: totalUpToDate,
          trackable: totalTrackable,
          failed,
          withInstallIssues: statuses.filter((s) => s.installIssues.length).length,
          skills: statuses,
          bySource: sourceGroups,
        };
        if (failed) {
          handleCommandError(
            options,
            "status",
            new Error(`Could not check ${failed} skill(s).`),
            data
          );
        } else if (isJsonEnabled(options)) printJson({ ok: true, command: "status", data });
        if (isJsonEnabled(options)) return;

        printSummary(statuses, totalUpToDate);
      } catch (error) {
        handleCommandError(options, "status", error);
      }
    });
}
