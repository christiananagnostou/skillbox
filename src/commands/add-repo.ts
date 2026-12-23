import { addSkill, previewAdd, printAddPreview, type AddPreview } from "../lib/add-skill.js";
import { getErrorMessage, handleCommandError } from "../lib/command.js";
import { parseRepoRef } from "../lib/github.js";
import { loadIndex } from "../lib/index.js";
import {
  printFailure,
  printInfo,
  printJson,
  printSuccess,
  startSpinner,
  stopSpinner,
} from "../lib/output.js";
import {
  fetchSourceMarkdown,
  listRepoSkills,
  repoFiles,
  writeRepoExtras,
} from "../lib/repo-skills.js";
import { buildMetadata, parseSkillMarkdown } from "../lib/skill-parser.js";
import type { SkillSource } from "../lib/types.js";

export type RepoAddOptions = {
  global?: boolean;
  dryRun?: boolean;
  revision?: string;
  name?: string;
  agents?: string;
  json?: boolean;
  list?: boolean;
  all?: boolean;
  skill?: string[];
};

type RepoInstallSummary = {
  installed: string[];
  updated: string[];
  skipped: string[];
  linked: string[];
  failed: Array<{ name: string; reason: string }>;
};

export function isRepoUrl(input: string): boolean {
  return Boolean(parseRepoRef(input));
}

export async function handleRepoInstall(input: string, options: RepoAddOptions): Promise<void> {
  const { ref, skills, tree, revision } = await listRepoSkills(input, options.revision);
  const repo = `${ref.owner}/${ref.repo}`;
  const skillNames = skills.map((skill) => skill.name).sort();

  if (options.list) {
    if (options.json) {
      printJson({ ok: true, command: "add", data: { repo: input, skills: skillNames } });
      return;
    }
    printInfo(`Repo Skills: ${ref.owner}/${ref.repo}`);
    printInfo("");
    printInfo(`Found ${skillNames.length} skill(s):`);
    for (const name of skillNames) {
      printInfo(`  - ${name}`);
    }
    return;
  }

  const selected = options.skill ?? [];
  if (!selected.length && !options.all && skills.length > 1) {
    handleCommandError(
      options,
      "add",
      new Error(
        `Found ${skills.length} skills. Inspect them with --list, select --skill <name>, or install all with --all.`
      ),
      { repo, skills: skillNames }
    );
    return;
  }
  if (selected.some((name) => !skillNames.includes(name))) {
    throw new Error("No matching skills found. Use --list to see available skills.");
  }
  const selectedSkills = skills.filter(
    (skill) => !selected.length || selected.includes(skill.name)
  );
  const total = selectedSkills.length;
  if (options.name !== undefined && total !== 1)
    throw new Error("Select a single skill with --skill when using --name.");
  if (new Set(selectedSkills.map((skill) => skill.name)).size !== total) {
    throw new Error("Ambiguous skill names. Use a GitHub tree URL for a specific skill folder.");
  }

  const plans: AddPreview[] = [];
  const summary: RepoInstallSummary = {
    installed: [],
    updated: [],
    skipped: [],
    linked: [],
    failed: [],
  };
  const index = await loadIndex();
  if (!options.json && !options.dryRun)
    printInfo(`Adding ${total} skill${total === 1 ? "" : "s"} from ${repo}...\n`);
  for (const [i, skill] of selectedSkills.entries()) {
    const name = options.name ?? skill.name;
    if (!options.json && !options.dryRun) startSpinner(`${name} (${i + 1}/${total})`);
    try {
      const source: SkillSource = {
        type: "git",
        repo,
        ref: ref.ref,
        revision,
        path: [ref.path, skill.path].filter(Boolean).join("/") || undefined,
      };
      const files = repoFiles(source, tree);
      const markdown = skill.markdown ?? (await fetchSourceMarkdown(source, files));
      const parsed = parseSkillMarkdown(markdown);
      if (!parsed.description) throw new Error("Skill frontmatter missing description.");
      const metadata = buildMetadata(parsed, source, name);
      if (options.dryRun) {
        const plan = await previewAdd(index, metadata, options, files);
        plans.push(plan);
        if (!options.json) printAddPreview(plan);
        continue;
      }
      const existing = index.skills.some((entry) => entry.name === name);
      await addSkill(index, metadata, markdown, options, (directory) =>
        writeRepoExtras(source, directory, files)
      );
      if (existing) summary.linked.push(name);
      else summary.installed.push(name);
      if (!options.json) printSuccess(name, existing ? "linked" : undefined);
    } catch (error) {
      const reason = getErrorMessage(error);
      summary.failed.push({ name, reason });
      if (!options.json) printFailure(name, reason);
    }
  }
  stopSpinner();
  const data = options.dryRun
    ? { repo, dryRun: true, plans, failed: summary.failed }
    : { repo, revision, ...summary };
  if (summary.failed.length) {
    const message =
      summary.failed.length === 1
        ? summary.failed[0].reason
        : `${summary.failed.length} skills failed to install.`;
    handleCommandError(options, "add", new Error(message), data);
    return;
  }
  if (options.json) {
    printJson({ ok: true, command: "add", data });
    return;
  }
  if (options.dryRun) {
    printInfo("No changes made.");
    return;
  }
  printInfo(`\nAdded ${total} skill${total === 1 ? "" : "s"} from ${repo}.`);
}
