import path from "node:path";
import type { AgentId, AgentPathMap } from "./agents.js";
import { agentPaths, isAgentId } from "./agents.js";
import type { ProjectEntry } from "./types.js";

export type ProjectAgentPathMap = Record<AgentId, AgentPathMap>;

export function buildProjectAgentPaths(
  projectRoot: string,
  project?: ProjectEntry
): ProjectAgentPathMap {
  const defaults = agentPaths(projectRoot);
  if (!project?.agentPaths) {
    return defaults;
  }

  const merged = { ...defaults } as ProjectAgentPathMap;
  for (const [agent, paths] of Object.entries(project.agentPaths)) {
    if (!isAgentId(agent) || !Array.isArray(paths) || !paths.length) {
      throw new Error(`Invalid agent path for ${agent}.`);
    }
    merged[agent] = {
      ...defaults[agent],
      project: paths.map((value) => resolveAgentPath(projectRoot, value)),
    };
  }

  return merged;
}

export function resolveAgentPath(root: string, value: string): string {
  const resolved = path.resolve(root, value);
  const relative = path.relative(root, resolved);
  if (
    !relative ||
    relative === ".." ||
    relative.startsWith(".." + path.sep) ||
    path.isAbsolute(relative)
  ) {
    throw new Error(`Agent path must be within the project: ${value}`);
  }
  return resolved;
}
