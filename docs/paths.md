# Where Skillbox installs agent skills

Each destination below contains `<name>/SKILL.md` plus any supporting files. Skillbox keeps the source copy in `~/.config/skillbox/skills/<name>/`. These are Skillbox’s default destinations. Agents can also scan other directories.

| Agent                                                 | CLI name      | User directory                  | Project directory   |
| ----------------------------------------------------- | ------------- | ------------------------------- | ------------------- |
| [Claude Code](https://code.claude.com/docs/en/skills) | `claude`      | `~/.claude/skills/`             | `.claude/skills/`   |
| [Codex](https://developers.openai.com/codex/skills/)  | `codex`       | `~/.agents/skills/`             | `.agents/skills/`   |
| [Cursor](https://cursor.com/docs/context/skills)      | `cursor`      | `~/.cursor/skills/`             | `.cursor/skills/`   |
| [OpenCode](https://opencode.ai/docs/skills/)          | `opencode`    | `~/.config/opencode/skills/`    | `.opencode/skills/` |
| [Amp](https://ampcode.com/news/agent-skills)          | `amp`         | `~/.config/agents/skills/`      | `.agents/skills/`   |
| [Antigravity](https://antigravity.google/docs/skills) | `antigravity` | `~/.gemini/antigravity/skills/` | `.agent/skills/`    |

## Can other agents read a skill?

Yes. `--agents` selects where Skillbox writes files. Agents decide which directories they read. For example, [OpenCode](https://opencode.ai/docs/skills/) also discovers skills in Claude and shared agent directories. A Codex install can be visible to other agents through `.agents/skills/`. A project install for both Codex and Amp uses one path. The preview marks this directory as shared. In JSON, `alsoFor` lists additional selected agents sharing the same managed path.

## Upgrading Codex installs

New Codex installs use `.agents/skills/` starting in v1.0. Skillbox continues to recognize the [older Codex location](https://github.com/openai/codex/issues/14337) under `.codex/skills/`. Recorded paths keep working for managed operations. Upgrading the CLI does not move your files or add a second link.

Run `skillbox show <name>` to inspect the current target. For a specific project, use [agent path overrides](scope.md#project-paths) before installing. Preview the result with `skillbox add owner/repo --skill <name> --agents codex --dry-run`.
