import os from "node:os";
import path from "node:path";
import type { Command } from "commander";
import terminalLink from "terminal-link";
import type { AgentId } from "../lib/agents.js";
import { discoverGlobalSkills } from "../lib/global-skills.js";
import { loadIndex } from "../lib/index.js";
import { formatInstallTarget, isProjectInstall, isUserInstall } from "../lib/installs.js";
import { isJsonEnabled, printInfo, printJson } from "../lib/output.js";
import { resolveRuntime } from "../lib/runtime.js";
import { readSkillDirEntries } from "../lib/skill-store.js";
import { groupByKey, sortByName } from "../lib/source-grouping.js";
import type { IndexedSkill, SkillSource } from "../lib/types.js";

type SkillEntry = Pick<IndexedSkill, "name" | "source" | "installs" | "disabled">;

function formatSource(source: SkillSource): string {
  if (source.type === "git" && source.repo) {
    const repo = source.repo;
    const url = repo.startsWith("https://") ? repo : `https://github.com/${repo}`;
    return terminalLink.isSupported ? terminalLink(repo, url) : repo;
  }
  if (source.type === "url" && source.url) {
    const url = URL.parse(source.url);
    if (url?.host === "raw.githubusercontent.com") {
      const [, owner, repo] = url.pathname.split("/");
      if (owner && repo) return `${owner}/${repo} (URL)`;
    }
    return url?.host || "url";
  }
  return source.type;
}

function formatTargets(skill: SkillEntry): string {
  if (skill.disabled) return "[disabled]";
  if (!skill.installs?.length) return "[none recorded]";
  const agents = skill.installs.map(formatInstallTarget);
  return [...new Set(agents)].sort().join(", ");
}

function printSkills(heading: string, skills: SkillEntry[]): void {
  const rows = skills.sort(sortByName).map((skill) => ({
    name: skill.name,
    targets: formatTargets(skill),
    source: formatSource(skill.source),
  }));
  const nameWidth = Math.max("Skill".length, ...rows.map((row) => row.name.length));
  const targetWidth = Math.max("Targets".length, ...rows.map((row) => row.targets.length));
  printInfo(`${heading} (${rows.length})`);
  rows.unshift({ name: "Skill", targets: "Targets", source: "Source" });
  for (const row of rows) {
    printInfo(`  ${row.name.padEnd(nameWidth)}  ${row.targets.padEnd(targetWidth)}  ${row.source}`);
  }
}

function printByScope(skills: SkillEntry[]): void {
  const user: SkillEntry[] = [];
  const projects = new Map<string, SkillEntry[]>();
  for (const skill of skills) {
    const installs = skill.installs ?? [];
    const targets = installs.filter(isUserInstall);
    if (targets.length || !installs.length) user.push({ ...skill, installs: targets });
    const byProject = groupByKey(
      installs.filter(isProjectInstall),
      (install) => install.projectRoot
    );
    for (const [root, projectInstalls] of byProject) {
      const entries = projects.get(root) ?? [];
      entries.push({ ...skill, installs: projectInstalls });
      projects.set(root, entries);
    }
  }
  if (user.length) printSkills("User skills", user);
  const home = os.homedir();
  const sorted = [...projects].sort(([a], [b]) => a.localeCompare(b));
  for (const [index, [root, projectSkills]] of sorted.entries()) {
    if (user.length || index > 0) printInfo("");
    const label = root.startsWith(home + path.sep) ? "~" + root.slice(home.length) : root;
    printSkills(label, projectSkills);
  }
}

async function listGlobalSkills(existing: SkillEntry[], agents: AgentId[]): Promise<SkillEntry[]> {
  const seen = new Set(existing.map((skill) => skill.name));
  const discovered = await discoverGlobalSkills(process.cwd(), agents);
  return discovered
    .filter((skill) => !seen.has(skill.name))
    .map((skill) => ({ ...skill, source: { type: "local" } }));
}

function selectSkills(skills: SkillEntry[], userOnly: boolean, agents?: string[]): SkillEntry[] {
  if (!userOnly && !agents) return skills;
  return skills.flatMap((skill) => {
    const installs = skill.installs?.filter(
      (install) =>
        (!userOnly || isUserInstall(install)) &&
        (!agents ||
          agents.includes(install.agent) ||
          install.alsoFor?.some((agent) => agents.includes(agent)))
    );
    if (!installs?.length && (agents || skill.installs?.length)) return [];
    return [{ ...skill, installs }];
  });
}

// Keep the legacy subcommands field for JSON consumers. A Markdown file can be documentation.
async function withSubcommands(
  skills: SkillEntry[]
): Promise<Array<SkillEntry & { subcommands: string[] }>> {
  const results = [];
  for (const skill of skills) {
    const dir = skill.installs?.[0]?.path;
    const { subcommands } = dir ? await readSkillDirEntries(dir) : { subcommands: [] };
    results.push({ ...skill, subcommands });
  }
  return results;
}

export function registerList(program: Command): void {
  program
    .command("list")
    .description("List local skills, agent targets, and sources")
    .option("--json", "JSON output")
    .option("--global", "List user-scope skills only")
    .option("--agents <agents>", "Comma-separated list of agents to scan")
    .action(async (options) => {
      const { agentList } = await resolveRuntime(options);
      const index = await loadIndex();
      const discovered = await listGlobalSkills(index.skills, agentList);
      const skills = selectSkills(
        [...index.skills, ...discovered],
        Boolean(options.global),
        options.agents ? agentList : undefined
      );

      if (isJsonEnabled(options)) {
        printJson({ ok: true, command: "list", data: { skills: await withSubcommands(skills) } });
      } else if (skills.length) {
        printByScope(skills);
      } else {
        printInfo(
          options.agents
            ? `No skills found for agent(s): ${agentList.join(", ")}`
            : "No skills installed."
        );
      }
    });
}
