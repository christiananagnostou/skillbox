#!/usr/bin/env node
import { createRequire } from "node:module";
import { Command, CommanderError } from "commander";

import { registerAdd } from "./commands/add.js";
import { registerConfig } from "./commands/config.js";
import { registerDisable } from "./commands/disable.js";
import { registerEnable } from "./commands/enable.js";
import { registerImport } from "./commands/import.js";
import { registerList } from "./commands/list.js";
import { registerMeta } from "./commands/meta.js";
import { registerProject } from "./commands/project.js";
import { registerRemove } from "./commands/remove.js";
import { registerRollback } from "./commands/rollback.js";
import { registerShow } from "./commands/show.js";
import { registerStatus } from "./commands/status.js";
import { registerUpdate } from "./commands/update.js";
import { handleCommandError } from "./lib/command.js";
import { printJson } from "./lib/output.js";
import { runOnboarding } from "./lib/onboarding.js";

const { version } = createRequire(import.meta.url)("../package.json") as { version: string };
const program = new Command();
const args = process.argv.slice(2);
const json = args.includes("--json");
let help = "";
if (json) {
  program.exitOverride().configureOutput({
    writeErr: () => {},
    writeOut: (text) => {
      help += text;
    },
  });
}
program.hook("preAction", async (_, action) => {
  if (["update", "rollback"].includes(action.name()) || action.opts().list || action.opts().dryRun)
    return;
  await runOnboarding(json);
});

program
  .name("skillbox")
  .description("Manage coding agent skills locally. You choose when to update.")
  .version(version);

program.commandsGroup("Skills");
registerList(program);
registerShow(program);
registerAdd(program);
registerStatus(program);
registerUpdate(program);
registerRollback(program);
registerDisable(program);
registerEnable(program);
registerRemove(program);

program.commandsGroup("Setup");
registerImport(program);
registerConfig(program);
registerProject(program);

registerMeta(program);
program.commandsGroup("Help");
program.helpCommand("help [command]", "Show help for a command");

try {
  await program.parseAsync();
} catch (error) {
  if (error instanceof CommanderError && error.exitCode === 0) {
    if (json) {
      if (error.code === "commander.version")
        printJson({ ok: true, command: "version", data: { version } });
      else printJson({ ok: true, command: "help", data: { help: help.trimEnd() } });
    }
  } else {
    const [first, second] = args;
    const command =
      ["config", "meta", "project"].includes(first) && second && !second.startsWith("-")
        ? `${first} ${second}`
        : (first ?? program.name());
    handleCommandError({ json }, command, error);
  }
}
