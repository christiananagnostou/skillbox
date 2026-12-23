import { detectAgents } from "./agent-detect.js";
import { loadConfig, saveConfig } from "./config.js";
import { printInfo } from "./output.js";

function printWelcome(): void {
  printInfo("");
  printInfo("Welcome to Skillbox");
  printInfo("Manage coding agent skills locally.");
  printInfo("");
}

function printDetectedAgents(agents: string[]): void {
  if (agents.length === 0) {
    printInfo("No agents detected. Select one with --agents when installing.");
  } else {
    printInfo("Detected agents:");
    for (const agent of agents) {
      printInfo(`  ✓ ${agent}`);
    }
  }
  printInfo("");
  printInfo("Run 'skillbox config set --add-agent <name>' to add more agents.");
  printInfo("");
}

export async function runOnboarding(quiet = false): Promise<void> {
  const config = await loadConfig();
  if (config.defaultAgents.length > 0) {
    return;
  }

  const detected = await detectAgents();

  if (!quiet) {
    printWelcome();
    printDetectedAgents(detected);
  }

  if (detected.length) await saveConfig({ ...config, defaultAgents: detected });
}
