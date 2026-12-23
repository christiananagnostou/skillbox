import type { AgentId } from "./agents.js";
import { allAgents, isAgentId } from "./agents.js";
import type { SkillboxConfig } from "./config.js";

export function parseAgentList(value?: string): AgentId[] {
  if (value === undefined) return [];
  const agents = value.split(",").map((agent) => agent.trim());
  const invalid = agents.find((agent) => !isAgentId(agent));
  if (invalid !== undefined) {
    throw new Error(`Unknown agent "${invalid}". Choose from ${allAgents.join(", ")}.`);
  }
  return [...new Set(agents.filter(isAgentId))];
}

export function resolveAgentList(override: string | undefined, config: SkillboxConfig): AgentId[] {
  const parsed = parseAgentList(override);
  if (parsed.length > 0) {
    return parsed;
  }
  if (config.defaultAgents.length > 0) {
    return parseAgentList(config.defaultAgents.join(","));
  }
  return [];
}
