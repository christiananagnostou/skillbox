import { detectAgents } from "./agent-detect.js";
import { loadConfig, saveConfig } from "./config.js";
import { printInfo } from "./output.js";

export async function runOnboarding(quiet = false): Promise<void> {
  const config = await loadConfig();
  if (config.defaultAgents.length) return;

  const detected = await detectAgents();
  if (!detected.length) return;

  await saveConfig({ ...config, defaultAgents: detected });
  if (!quiet) printInfo(`Detected agents: ${detected.join(", ")}`);
}
