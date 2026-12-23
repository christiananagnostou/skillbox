import type { Command } from "commander";
import { isJsonEnabled, printInfo, printJson } from "../lib/output.js";

const AGENT_SNIPPET = `Use skillbox list --json and skillbox show <name> --json to inspect local skills.
Use skillbox status --json to check remote SKILL.md files. Scripts can change independently.
Verify the source and review instructions and scripts before installing or updating.
Limit changes to the requested skills and agents.
List names with skillbox add owner/repo --list --json.
Install with skillbox add owner/repo --skill <name> --agents <agent> --json.
Update one shared skill with skillbox update <name> --json`;

export function registerAgent(program: Command): void {
  program
    .command("agent")
    .description("Print instructions for coding agents")
    .option("--json", "JSON output")
    .action((options) => {
      if (isJsonEnabled(options)) {
        printJson({ ok: true, command: "agent", data: { snippet: AGENT_SNIPPET } });
        return;
      }
      printInfo(AGENT_SNIPPET);
    });
}
