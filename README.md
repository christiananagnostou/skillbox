# Skillbox — a local CLI for managing agent skills

Skillbox is a local, open-source agent skills manager for Claude Code, Codex, Cursor, OpenCode, Amp, and Antigravity. Preview a `SKILL.md` install, review script changes, install an exact GitHub commit, and roll back an update offline.

The [`skillbox` npm package](https://www.npmjs.com/package/skillbox) comes from [christiananagnostou/skillbox](https://github.com/christiananagnostou/skillbox). It keeps one library on your machine. There’s no central skill registry or background updater.

[![CI](https://github.com/christiananagnostou/skillbox/actions/workflows/ci.yml/badge.svg)](https://github.com/christiananagnostou/skillbox/actions/workflows/ci.yml)
[![npm version](https://img.shields.io/npm/v/skillbox.svg)](https://www.npmjs.com/package/skillbox)

## Get started

Install the CLI with Node.js 22.12 or later. Then preview this repository’s Skillbox guide for Codex.

```bash
npm install -g skillbox
skillbox add christiananagnostou/skillbox --skill skillbox --agents codex --dry-run
```

The preview shows the GitHub commit, files, scripts, and destination paths without writing anything. Follow the review link to read the files at that commit. Replace `COMMIT_SHA` below with the full SHA from the preview.

```bash
skillbox add christiananagnostou/skillbox --skill skillbox --agents codex --revision COMMIT_SHA
skillbox show skillbox
```

New Codex installs go to `~/.agents/skills/` by default. Other agents can read this shared directory. Existing Codex installs keep their recorded paths. See the [directory and upgrade guide](https://github.com/christiananagnostou/skillbox/blob/main/docs/paths.md).

Use `skillbox add owner/repo --list` to see names. If a repository has multiple skills, select one with `--skill` or repeat the flag to select several. Only `--all` installs every skill in a multi-skill repository. Use `--agents claude,codex` to share it with both agents. The default is a user-level install for the agents saved in your config on first run. Check those defaults with `skillbox config get`.

## Where does Skillbox store agent skills?

- Skillbox stores one version per name in `~/.config/skillbox/skills/`. Agents use links or copies. An update affects every project linked to that version.
- A GitHub install includes the skill’s supporting files and scripts. A direct `SKILL.md` URL brings in just the Markdown. A local import leaves the original folder in place.
- `skillbox status` checks for changes to GitHub skills, including their supporting files, and checks the Markdown for direct URLs.

## How do I review a skill update before applying it?

```bash
skillbox status
skillbox update skillbox --diff
skillbox update skillbox --revision COMMIT_SHA
```

`status` summarizes current skills and shows what needs attention, including missing installs and edited copies. `--diff` previews text and permission changes without applying them. It flags binary and large files for separate review. Use the commit from this update preview to apply exactly what you reviewed. Future checks still follow the branch.

For example, an update can change a script while leaving `SKILL.md` untouched. Here’s an excerpt from the [reproducible update example](https://github.com/christiananagnostou/skillbox/blob/main/docs/testing.md#manual-smoke-test).

```diff
--- a/scripts/tool
+++ b/scripts/tool
@@ -1,1 +1,1 @@
-first
\ No newline at end of file
+second
\ No newline at end of file
```

## Does Skillbox run downloaded scripts?

Skillbox writes the files without executing the skill’s scripts. **Read the instructions and scripts before installing or updating.** Your agent can follow those instructions and run commands with its permissions. Skillbox does not vet publishers, scan for malware, or sandbox your agent.

## How do I undo a skill update?

Run `skillbox rollback skillbox --dry-run` to see the saved version and affected paths. Run `skillbox rollback skillbox` to restore it offline. Substitute the name you installed. Skillbox keeps one previous version after a file-changing update and consumes it on restore. It checks the local files and managed copies before replacing them.

## Everyday commands

| Command                    | What it does                                                   |
| -------------------------- | -------------------------------------------------------------- |
| `skillbox list`            | List skills on this machine                                    |
| `skillbox show <name>`     | Read the installed instructions, source, and recorded targets  |
| `skillbox status`          | Check for changes to instructions and supporting files         |
| `skillbox update <name>`   | Refresh one skill after reviewing it with `--diff`             |
| `skillbox rollback <name>` | Restore the previous local version across managed targets      |
| `skillbox disable <name>`  | Remove managed links and copies while keeping the stored skill |
| `skillbox enable <name>`   | Restore those links and copies                                 |
| `skillbox remove <name>`   | Remove the stored skill and its managed installs               |

The [CLI reference](https://github.com/christiananagnostou/skillbox/blob/main/docs/cli.md) covers importing local skills, configuring defaults, and installing from a specific GitHub commit. See [project scope](https://github.com/christiananagnostou/skillbox/blob/main/docs/scope.md) for per-project installs.

**Upgrading from 0.3.x?** Use `skillbox update --all` for bulk updates. Bare `update` stops without changing anything. See [CLI changes](https://github.com/christiananagnostou/skillbox/blob/main/docs/cli.md#upgrading-from-03x) and [how Skillbox protects existing files](https://github.com/christiananagnostou/skillbox/blob/main/docs/storage.md).

## How do I verify the Skillbox CLI?

Check the [npm package and release provenance](https://github.com/christiananagnostou/skillbox/blob/main/docs/distribution.md) against the [GitHub release](https://github.com/christiananagnostou/skillbox/releases).

## Scripts and agents

Use `--json` for structured output. Start with `skillbox list --json` or `skillbox show skillbox --json`. Check `ok` before using `data`. Errors include `error.message` and return a nonzero exit code, including [partial failures](https://github.com/christiananagnostou/skillbox/blob/main/docs/cli.md#json-output).

## Development

```bash
git clone https://github.com/christiananagnostou/skillbox
cd skillbox
npm ci
npm run dev --silent -- --help
npm test
```

Use Node.js 26 LTS for development (`nvm use` if installed). CI also tests Node.js 22 and 24. `npm run dev --silent -- <args>` builds and runs the local CLI. Use `npm link` only if you want the global `skillbox` command to point to this checkout.

## License

MIT
