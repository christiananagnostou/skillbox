# ![Skillbox](https://raw.githubusercontent.com/christiananagnostou/skillbox/main/docs/images/skillbox.webp)

**Skillbox is a local CLI for managing agent skills.** Share one `SKILL.md` library across Claude Code, Codex, Cursor, OpenCode, Amp, and Antigravity. You control when skills update.

## Get started

With Node.js 22.12 or later, install [Skillbox](https://www.npmjs.com/package/skillbox) and see which skills you already have.

```sh
npm install -g skillbox
skillbox list
```

No skills yet? [Install your first skill](https://github.com/christiananagnostou/skillbox/blob/main/docs/cli.md#install-your-first-skill) from GitHub.

## Review an update

A script can change even when `SKILL.md` stays the same. Here’s a preview for a skill named `changelog`.

```sh
skillbox update changelog --diff
```

```diff
-git log --oneline
+git log --oneline --no-merges
```

The new script skips merge commits. [Try this example](https://github.com/christiananagnostou/skillbox/blob/main/docs/testing.md#readme-example) or substitute a skill from your list. The preview leaves your files untouched.

| Task                     | Command                       |
| ------------------------ | ----------------------------- |
| Check for updates        | `skillbox status`             |
| Read the installed skill | `skillbox show changelog`     |
| Undo an update offline   | `skillbox rollback changelog` |
| Disable a skill          | `skillbox disable changelog`  |
| Enable it again          | `skillbox enable changelog`   |

Skillbox downloads files directly from the source. It never runs a skill’s scripts. Your agent can, so [review the files](https://github.com/christiananagnostou/skillbox/blob/main/docs/cli.md#reviewing-sources) before installing or updating.

## For agents

Use `skillbox list --json` in scripts. Check `ok` before reading `data`. See the [agent guide](https://github.com/christiananagnostou/skillbox/blob/main/skills/skillbox/SKILL.md) and [JSON reference](https://github.com/christiananagnostou/skillbox/blob/main/docs/cli.md#json-output).

[Commands](https://github.com/christiananagnostou/skillbox/blob/main/docs/cli.md) · [Agent paths](https://github.com/christiananagnostou/skillbox/blob/main/docs/paths.md) · [Storage](https://github.com/christiananagnostou/skillbox/blob/main/docs/storage.md) · [Verify npm](https://github.com/christiananagnostou/skillbox/blob/main/docs/distribution.md) · [Development](https://github.com/christiananagnostou/skillbox/blob/main/docs/testing.md) · [MIT](https://github.com/christiananagnostou/skillbox/blob/main/LICENSE)
