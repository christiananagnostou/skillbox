import { saveIndex, sortIndex, upsertSkill } from "./index.js";
import { storeSkill, type WriteExtras } from "./skill-store.js";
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

export async function addSkill(
  index: SkillIndex,
  metadata: SkillMetadata,
  markdown: string,
  options: { global?: boolean; agents?: string },
  writeExtras?: WriteExtras
): Promise<SkillInstall[]> {
  const { name, source } = metadata;
  const existing = index.skills.find((entry) => entry.name === name);
  if (existing && !sameSource(existing.source, source)) {
    throw new Error(`Skill ${name} already belongs to another source. Choose a different --name.`);
  }
  if (existing?.disabled)
    throw new Error(`Skill ${name} is disabled. Use skillbox enable ${name} first.`);
  const installs = await resolveInstalls(name, options, existing);
  const targets = await checkInstalls(name, installs);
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
