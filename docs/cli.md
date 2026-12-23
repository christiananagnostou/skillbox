# Skillbox CLI reference

Run `skillbox --help` for the command list and `skillbox <command> --help` for options. Use `--json` in scripts and check [the result](#json-output) before continuing.

## Defaults

On first run, Skillbox saves the agents it detects in `~/.config/skillbox/config.json`. Use `skillbox config get` to see the current settings. If no agents were detected, specify `--agents` when installing.

- Installs use [user scope](scope.md) by default. `--global` overrides a project default for one install.
- `--agents claude,codex` selects the agents for an install. Without it, Skillbox uses the configured agents.
- Skillbox uses [symlinks on macOS and Linux and copies on Windows](storage.md) by default.

## Reviewing sources

Check the full repository owner and name or the URL, then review the instructions and any scripts at the source before installing or updating. `--list` shows names only. A branch can change between review and installation. For a specific GitHub revision, use a folder URL of the form `https://github.com/owner/repo/tree/<commit>/skills/<name>`. Future checks and updates will use that same revision.

Remote installs, repository listings, checks, and updates contact the source. For GitHub API and raw file requests, Skillbox can authenticate using `GITHUB_TOKEN`, `GH_TOKEN`, or the GitHub CLI. Source locations are saved locally, so keep credentials out of URLs.

## Commands

### skillbox add <url>

Install a single Markdown file from a direct URL and sync it to agent folders. Use a GitHub repository or folder URL for skills with supporting files.

Examples:

- skillbox add https://example.com/skill/SKILL.md
- skillbox add https://example.com/skill/SKILL.md --name my-skill
- skillbox add https://example.com/skill/SKILL.md --name my-skill --agents claude,cursor
- skillbox add https://example.com/skill/SKILL.md --global

Behavior:

- Checks the skill’s name and description. These checks do not establish trust in its contents.
- If name cannot be inferred, requires --name.
- Generates skill.json in canonical store.
- Syncs to default agent targets unless --agents is provided.
- Defaults to user scope. Set `skillbox config set --default-scope project` to target projects.

### skillbox add <repo>

Install skills from a GitHub repo (or repo URL). Supports repo paths like `https://github.com/org/repo/tree/main/skills/frontend-design` to install a specific skill folder. If the repo name is `skills` and no path is provided, Skillbox scans the whole repo tree for SKILL.md files.

Examples:

- skillbox add owner/repo --list
- skillbox add https://github.com/org/repo --list
- skillbox add owner/repo --skill linting --agents codex
- skillbox add https://github.com/org/repo/tree/main/skills/frontend-design

Behavior:

- Uses the GitHub tree API to discover skills.
- A top-level `SKILL.md` uses its frontmatter name or the repository name. Use that name with `--skill`. An explicit `--name` overrides the installation name for a single selected skill.
- Re-adding the same source reuses its installed version. A different source requires another name. See [upgrading existing installs](storage.md).
- Installs all discovered skills by default, or use --skill to select specific ones.
- Downloads supporting files from the skill directory, including scripts. For a top-level skill this can include files from the entire repository. Skillbox writes its own `skill.json`.
- Tracks repo metadata so `skillbox update` refreshes from the repo.

### skillbox convert <url>

Save a source document and create a draft for manual editing. The `--agent` flag prints guidance for refining the draft.

Examples:

- skillbox convert https://example.com/blog-post
- skillbox convert https://example.com/blog-post --agent
- skillbox convert https://example.com/blog-post --name research-skill --output ./drafts

Behavior:

- Fetches content.
- Writes a draft SKILL.md, skill.json, and source.txt into a new output directory.
- If --agent is set, the agent should refine the draft and SKILL.md using source.txt.

### skillbox list

List indexed skills and discovered user skills by scope. Each row shows the name, recorded targets, and source. For GitHub repositories this includes the owner. Direct URLs show the host or the repository for raw GitHub files. Use `--global` for user scope and `--agents` to filter by agent.

`[disabled]` means Skillbox removed the managed installs and retained their targets. `[none recorded]` means the index has no install paths. `[external]` identifies an original directory. `skills/ [legacy]` identifies an older project record for a shared skills folder. The list does not check whether every recorded path is still active.

### skillbox show <name>

Read the stored instructions, source, recorded targets, and top-level supporting files for an indexed skill. Git sources show the recorded branch or revision. For a disabled skill the paths are saved for restoration. In JSON, `subcommands` retains the names of additional Markdown files for compatibility.

### skillbox status

Compare the installed markdown checksum with the remote URL or Git `SKILL.md` at the recorded ref and path. Changes confined to supporting files do not affect this check. The check covers disabled remote skills too. Local skills are untracked. A failed check leaves the last successful check time intact.

Examples:

- skillbox status
- skillbox status --json

Output includes:

- name
- source type
- current checksum
- remote checksum
- outdated: true/false

### skillbox update [name]

Use `skillbox update <name>` after reviewing the upstream files. GitHub updates can add, replace, or remove scripts and other supporting files even when `status` reports no Markdown change. Omitting the name refreshes every enabled URL and Git skill, including those reported as current. Local and disabled entries are skipped.

Examples:

- skillbox update my-skill
- skillbox update my-skill --project /path/to/repo

Behavior:

- Updates the shared canonical files and refreshes the selected installs. All symlinks see the shared version, even with `--project`. See [project scope](scope.md).

### skillbox disable <name> and skillbox enable <name>

Disable removes verified managed links or copies across scopes and keeps the canonical skill. Enable restores those targets. Neither operation overwrites a conflicting folder.

### skillbox remove <name>

Remove a skill from the canonical store and agent installs. Use --project to remove only a project’s installs and keep the canonical copy.

Examples:

- skillbox remove linting
- skillbox remove linting --project /path/to/repo

Behavior:

- Removes verified managed installs. Original directories discovered during imports stay on disk.
- Removes the canonical skill directory unless --project is used.
- Updates the index to forget removed installs.

### skillbox import [path]

Import a local `SKILL.md` into the Skillbox store. A path import leaves supporting files in the original directory and does not install to any agent. `--global` scans user agent folders and records the original directories as external.

Examples:

- skillbox import .claude/skills/my-skill
- skillbox import /path/to/skill
- skillbox import --global

### skillbox meta set <name>

Set metadata fields for a skill.

Examples:

- skillbox meta set my-skill --category docs --category testing
- skillbox meta set my-skill --tag internal --tag format
- skillbox meta set my-skill --namespace team-ai

### skillbox config get

Show current config.

Examples:

- skillbox config get
- skillbox config get --json

### skillbox config set

Set config defaults.

Examples:

- skillbox config set --default-scope user
- skillbox config set --default-agent claude --default-agent cursor
- skillbox config set --add-agent codex
- skillbox config set --install-mode symlink
- skillbox config set --install-mode copy

### skillbox project add <path>

Register a project and its agent skill paths. Repeat `--agent-path agent=path` to set custom directories inside the project.

Examples:

- skillbox project add /path/to/repo

### skillbox project list

List tracked projects and their installed skills.

Examples:

- skillbox project list
- skillbox project list --json

### skillbox project inspect <path>

Show a single project with agent path overrides and installed skills.

Examples:

- skillbox project inspect /path/to/repo
- skillbox project inspect /path/to/repo --json

### skillbox project sync <path>

Restore missing managed installs and refresh verified copies. External folders and disabled skills are skipped.

Examples:

- skillbox project sync /path/to/repo
- skillbox project sync /path/to/repo --json

### skillbox agent

Print a short guide to inspecting and changing individual skills for `AGENTS.md` or `CLAUDE.md`. See also the [Skillbox skill](../skills/skillbox/SKILL.md).

Examples:

- skillbox agent
- skillbox agent --json

## JSON output

Pass `--json` after the command to write a single JSON object to stdout. Success exits with code 0. Failures, including invalid arguments and partial batch failures, exit with a nonzero code. Check `ok` before reading `data`.

```json
{ "ok": true, "command": "list", "data": { "skills": [] } }
```

```json
{ "ok": false, "command": "show", "error": { "message": "Skill not found: demo" } }
```

For partial failures, `add`, `status`, and `update` include results in `data` alongside `error.message`.
