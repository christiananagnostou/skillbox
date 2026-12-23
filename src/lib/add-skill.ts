import { loadConfig } from "./config.js";
import { saveIndex, sortIndex, upsertSkill } from "./index.js";
import { formatInstallTarget, isSharedPath } from "./installs.js";
import { inspectPath } from "./managed-files.js";
import { printInfo } from "./output.js";
import type { TreeEntry } from "./repo-skills.js";
import { checkStore, skillDir, verifySkill, storeSkill, type WriteExtras } from "./skill-store.js";
import { checkInstalls, resolveInstalls, syncInstalls } from "./sync.js";
import type { SkillIndex, SkillInstall, SkillMetadata, SkillSource } from "./types.js";

function sameSource(a: SkillSource, b: SkillSource): boolean {
  return (
    a.type === b.type &&
    a.url === b.url &&
    a.repo === b.repo &&
    (a.path ?? "") === (b.path ?? "") &&
    (a.ref ?? "main") === (b.ref ?? "main")
  );
}

type AddOptions = { global?: boolean; agents?: string; dryRun?: boolean; revision?: string };

async function planAdd(index: SkillIndex, metadata: SkillMetadata, options: AddOptions) {
  const { name, source } = metadata;
  const existing = index.skills.find((entry) => entry.name === name);
  if (existing && !sameSource(existing.source, source)) {
    throw new Error(`Skill ${name} already belongs to another source. Choose a different --name.`);
  }
  if (existing?.disabled)
    throw new Error(`Skill ${name} is disabled. Use skillbox enable ${name} first.`);
  if (existing && options.revision && existing.source.revision !== source.revision)
    throw new Error(
      `Use skillbox update ${name} --revision ${options.revision} to change an installed version.`
    );
  const installs = await resolveInstalls(name, options, existing);
  const targets = await checkInstalls(name, installs, options.dryRun);
  return { existing, installs, targets };
}

export type AddPreview = {
  name: string;
  action: "install" | "link";
  source: SkillSource;
  files: string[];
  scripts: string[];
  executables: string[];
  targets: SkillInstall[];
  sharedPaths: string[];
};

export async function previewAdd(
  index: SkillIndex,
  metadata: SkillMetadata,
  options: AddOptions,
  entries?: TreeEntry[]
): Promise<AddPreview> {
  const { name } = metadata;
  const { existing, installs } = await planAdd(index, metadata, { ...options, dryRun: true });
  const files: string[] = [];
  const executables: string[] = [];
  const record = (file: string, executable: boolean) => {
    if (file === "skill.json") return;
    files.push(file);
    if (executable) executables.push(file);
  };
  if (existing) {
    await verifySkill(existing, (file, _bytes, mode) => record(file, Boolean(mode & 0o111)));
  } else {
    await checkStore();
    if (await inspectPath(skillDir(name)))
      throw new Error(`Skill directory already exists: ${skillDir(name)}`);
    if (entries) for (const file of entries) record(file.path, file.mode === "100755");
    else record("SKILL.md", false);
  }
  const { installMode } = await loadConfig();
  return {
    name,
    action: existing ? "link" : "install",
    source: existing?.source ?? metadata.source,
    files: files.sort(),
    scripts: files.filter((file) => /(^|\/)scripts\//i.test(file)),
    executables: executables.sort(),
    sharedPaths: installs.filter((i) => isSharedPath(i.path)).map((i) => i.path),
    targets: installs.map((target) => ({ ...target, mode: target.mode ?? installMode })),
  };
}

export function printAddPreview(plan: AddPreview): void {
  const { source } = plan;
  printInfo(
    `Would ${plan.action} ${plan.name}${plan.action === "link" ? " (installed version)" : ""}`
  );
  if (source.repo)
    printInfo(`  Source    ${source.repo}@${source.ref}${source.path ? "/" + source.path : ""}`);
  if (source.url) {
    const url = new URL(source.url);
    printInfo(`  Source    ${url.origin}${url.pathname}`);
  }
  if (source.revision) {
    printInfo(`  Commit    ${source.revision}`);
    if (source.repo)
      printInfo(
        `  Review    https://github.com/${source.repo}/tree/${source.revision}/${source.path?.split("/").map(encodeURIComponent).join("/") ?? ""}`
      );
  }
  for (const file of plan.files) {
    const label = plan.executables.includes(file)
      ? "executable"
      : plan.scripts.includes(file)
        ? "script"
        : "file";
    printInfo(`  ${label.padEnd(12)}${file}`);
  }
  for (const target of plan.targets)
    printInfo(`  Target    ${formatInstallTarget(target)} (${target.mode})  ${target.path}`);
  if (plan.sharedPaths.length) printInfo("  Other agents can also read .agents/skills.");
}

export async function addSkill(
  index: SkillIndex,
  metadata: SkillMetadata,
  markdown: string,
  options: AddOptions,
  writeExtras?: WriteExtras
): Promise<SkillInstall[]> {
  const { existing, installs, targets } = await planAdd(index, metadata, options);
  const skill = existing ?? (await storeSkill(metadata, markdown, writeExtras));
  // Re-adding the same source links the current version. Only update may replace it.
  try {
    await syncInstalls(skill, targets);
  } finally {
    const successful = installs.filter((install) => install.mode);
    index.skills = upsertSkill(index, { ...skill, installs: successful }).skills;
    await saveIndex(sortIndex(index));
  }
  return installs;
}
