import { getErrorMessage } from "./command.js";
import { fetchSourceMarkdown } from "./repo-skills.js";
import { hashContent } from "./skill-store.js";
import type { IndexedSkill } from "./types.js";

export type SkillStatus = {
  name: string;
  source: string;
  trackable: boolean;
  outdated: boolean;
  localChecksum: string;
  remoteChecksum?: string;
  error?: string;
};

type StatusSkill = Pick<IndexedSkill, "name" | "source" | "checksum">;

export async function checkSkillStatus(skill: StatusSkill): Promise<SkillStatus> {
  const status = {
    name: skill.name,
    source: skill.source.type,
    localChecksum: skill.checksum,
    trackable: skill.source.type === "git" || skill.source.type === "url",
    outdated: false,
  };
  if (!status.trackable) return status;
  try {
    const remoteChecksum = hashContent(await fetchSourceMarkdown(skill.source));
    return { ...status, remoteChecksum, outdated: remoteChecksum !== skill.checksum };
  } catch (error) {
    return { ...status, error: getErrorMessage(error, "Failed to check") };
  }
}
