# Skillbox

**A local CLI for managing agent skills.** Preview installs, review script changes, and roll back offline.

[![npm version](https://img.shields.io/npm/v/skillbox.svg)](https://www.npmjs.com/package/skillbox)
[![CI](https://github.com/christiananagnostou/skillbox/actions/workflows/ci.yml/badge.svg)](https://github.com/christiananagnostou/skillbox/actions/workflows/ci.yml)
[![License MIT](https://img.shields.io/badge/license-MIT-7567d8.svg)](https://github.com/christiananagnostou/skillbox/blob/main/LICENSE)

[![Skillbox update preview. The changelog script adds --no-merges to git log. No files change during review.](https://raw.githubusercontent.com/christiananagnostou/skillbox/main/docs/images/skillbox-diff.svg)](https://github.com/christiananagnostou/skillbox/blob/main/docs/testing.md#readme-example)

One local `SKILL.md` library for **Claude Code, Codex, Cursor, OpenCode, Amp, and Antigravity**. Install directly from GitHub or a Markdown URL. You control updates. No central skill registry or background updater.

## Get started

Install the [CLI](https://www.npmjs.com/package/skillbox) with Node.js 22.12 or later.

```bash
npm install -g skillbox
```

**Preview the [Skillbox guide](https://github.com/christiananagnostou/skillbox/blob/main/skills/skillbox/SKILL.md) for Codex.** These examples use Bash or Zsh.

```bash
skillbox add --dry-run --agents codex \
  christiananagnostou/skillbox
```

Follow the **Review** link to read the files. Check the target path. Codex uses `~/.agents/skills/` by default, which [other agents can read](https://github.com/christiananagnostou/skillbox/blob/main/docs/paths.md). To install exactly what you reviewed, replace `COMMIT_SHA` with the full commit from the preview.

```bash
skillbox add --agents codex \
  --revision COMMIT_SHA \
  christiananagnostou/skillbox
skillbox show skillbox
```

Trying another repository? Run `skillbox add owner/repo --list` to see its skills. Use `--skill NAME` to pick one.

> **Does Skillbox run downloaded scripts?** No. Your agent can run them with its own permissions. Review instructions and scripts before installing. Skillbox does not vet publishers or sandbox your agent.

## Review an update

A script can change even when `SKILL.md` stays the same. Use `--diff` to review changes without writing files.

```bash
skillbox status
skillbox update skillbox --diff
```

| Task                                 | Command                                          |
| ------------------------------------ | ------------------------------------------------ |
| See installed skills and sources     | `skillbox list`                                  |
| Apply a reviewed GitHub commit       | `skillbox update skillbox --revision COMMIT_SHA` |
| Restore the previous version offline | `skillbox rollback skillbox`                     |
| Disable without deleting             | `skillbox disable skillbox`                      |
| Restore access                       | `skillbox enable skillbox`                       |

Try these commands with any installed skill name. Skillbox keeps one library in `~/.config/skillbox/skills/`. When an update changes files, it saves one previous version. Rollback restores it once across all managed targets.

## For agents and scripts

```bash
skillbox list --json
skillbox update skillbox --diff --json
```

Check `ok` before reading `data`. Errors return a nonzero exit code and `error.message`. See the [JSON reference](https://github.com/christiananagnostou/skillbox/blob/main/docs/cli.md#json-output) and [agent guide](https://github.com/christiananagnostou/skillbox/blob/main/skills/skillbox/SKILL.md).

[CLI reference](https://github.com/christiananagnostou/skillbox/blob/main/docs/cli.md) · [Project installs](https://github.com/christiananagnostou/skillbox/blob/main/docs/scope.md) · [Local storage](https://github.com/christiananagnostou/skillbox/blob/main/docs/storage.md) · [Upgrading](https://github.com/christiananagnostou/skillbox/blob/main/docs/cli.md#upgrading-to-10) · [Verify npm](https://github.com/christiananagnostou/skillbox/blob/main/docs/distribution.md) · [Development](https://github.com/christiananagnostou/skillbox/blob/main/docs/testing.md)
