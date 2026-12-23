# Skillbox

**One local skill library for your coding agents.** You choose where skills come from, which agents get them, and when to update.

Skillbox is a command-line tool that installs skills directly from GitHub or a `SKILL.md` URL. It records each source on your machine, works without a central skill registry, and has no background updater.

[![CI](https://github.com/christiananagnostou/skillbox/actions/workflows/ci.yml/badge.svg)](https://github.com/christiananagnostou/skillbox/actions/workflows/ci.yml)
[![npm version](https://img.shields.io/npm/v/skillbox.svg)](https://www.npmjs.com/package/skillbox)

## Get started

Install the CLI with Node.js 22.12 or later. Then list this repository’s skills without installing any of them.

```bash
npm install -g skillbox
skillbox add christiananagnostou/skillbox --list
```

`--list` shows names only. Check the repository owner and [read the skill’s files](https://github.com/christiananagnostou/skillbox/tree/main/skills/skillbox). This example installs the Skillbox guide for Codex and shows the installed instructions.

```bash
skillbox add christiananagnostou/skillbox --skill skillbox --agents codex
skillbox show skillbox
```

Keep `--skill` to install just one skill. **Without it, Skillbox installs every skill it finds in that repository.** Use `--agents claude,codex` to share it with both agents. The default is a user-level install for the agents saved in your config on first run. Check those defaults with `skillbox config get`.

## What Skillbox does with your files

- Skillbox stores one version per name in `~/.config/skillbox/skills/`. Agents use links or copies. An update affects every project linked to that version.
- A GitHub install includes the skill’s supporting files and scripts. A direct `SKILL.md` URL brings in just the Markdown. Skillbox writes the files without running the skill’s scripts.
- `skillbox status` contacts the recorded sources and checks **only `SKILL.md`**. A script can change while that check still reports the skill as current.
- `skillbox update <name>` refreshes the skill, including supporting files from GitHub. Omitting the name refreshes every enabled remote skill.

**Review the instructions and scripts before installing or updating.** Your agent can follow those instructions and run commands with its permissions. Skillbox does not vet publishers, scan for malware, or sandbox your agent.

## Everyday commands

| Command                   | What it does                                                   |
| ------------------------- | -------------------------------------------------------------- |
| `skillbox list`           | List skills on this machine                                    |
| `skillbox show <name>`    | Read the installed instructions, source, and recorded targets  |
| `skillbox status`         | Check for upstream Markdown changes without installing updates |
| `skillbox update <name>`  | Refresh one skill after reviewing its source                   |
| `skillbox disable <name>` | Remove managed links and copies while keeping the stored skill |
| `skillbox enable <name>`  | Restore those links and copies                                 |
| `skillbox remove <name>`  | Remove the stored skill and its managed installs               |

The [CLI reference](docs/cli.md) covers importing local skills, configuring defaults, and installing from a specific GitHub commit. See [project scope](docs/scope.md) for per-project installs.

Starting with v0.3.8, Skillbox checks for conflicting folders and local edits before replacing managed copies. See [storage and upgrades](docs/storage.md) for how it handles older installs.

## Supported agents

Skillbox supports Claude Code, Codex, Cursor, OpenCode, Amp, and Antigravity. See [agent directories](docs/paths.md) for the user and project paths.

## Scripts and agents

Use `--json` for structured output. Start with `skillbox list --json` or `skillbox show skillbox --json`. Check `ok` before using `data`. Errors include `error.message` and return a nonzero exit code, including [partial failures](docs/cli.md#json-output).

## Development

```bash
git clone https://github.com/christiananagnostou/skillbox
cd skillbox
npm install
npm run build
npm link
```

## License

MIT
