export type SkillSourceType = "url" | "git" | "local";

export type SkillSource = {
  type: SkillSourceType;
  url?: string;
  repo?: string;
  path?: string;
  ref?: string;
  revision?: string;
};

export type SkillMetadata = {
  name: string;
  version: string;
  description?: string;
  entry: string;
  namespace?: string;
  categories?: string[];
  tags?: string[];
  source: SkillSource;
  checksum: string;
  updatedAt: string;
};

export type PreviousVersion = {
  treeChecksum: string;
  checksum: string;
  updatedAt: string;
  revision?: string;
};

export type IndexedSkill = {
  previous?: PreviousVersion;
  name: string;
  source: SkillSource;
  checksum: string;
  updatedAt: string;
  treeChecksum?: string;
  lastChecked?: string;
  lastSync?: string;
  namespace?: string;
  categories?: string[];
  tags?: string[];
  installs?: SkillInstall[];
  disabled?: boolean;
};

export type SkillInstallScope = "user" | "project";

export type SkillInstall = {
  scope: SkillInstallScope;
  agent: string;
  alsoFor?: string[];
  path: string;
  projectRoot?: string;
  mode?: "symlink" | "copy" | "external";
  copyChecksum?: string;
};

export type SkillIndex = {
  version: 1;
  skills: IndexedSkill[];
};

export type ProjectEntry = {
  root: string;
  agentPaths?: Record<string, string[]>;
  skills?: string[];
};

export type ProjectIndex = {
  version: 1;
  projects: ProjectEntry[];
};
