# Skillbox CLI reference

Run `skillbox --help` for the command list and `skillbox <command> --help` for options. Use `--json` in scripts and check [the result](#json-output) before continuing.

## Upgrading to 1.0

Install `skillbox@1` with npm. Existing indexes, sources, install modes and recorded paths stay readable. New Codex installs use [the shared agent skills directory](paths.md#upgrading-codex-installs). GitHub shorthand for a new install resolves the repository’s default branch. Existing skills continue tracking their recorded ref.

The documented commands, flags, JSON field names and types, and success and failure exit behavior are the v1 interface. New optional fields and commands may be added in minor versions. Human-readable layout, error wording, internal storage, and the hidden deprecated `meta set` compatibility command are outside that interface. Use the CLI for automation.

## Upgrading from 0.3.x

- For a repository with multiple skills, select one or more with `--skill`, or explicitly use `--all`. A single discovered skill still installs without a selector.
- Replace bare `skillbox update` with `skillbox update <name>` or `skillbox update --all`. Add `--dry-run` to preview either operation.
- `skillbox agent` and `skillbox convert` were removed. See the [Skillbox skill](../skills/skillbox/SKILL.md) for agent usage. Write a `SKILL.md` and import it to manage a local skill.
- Existing metadata is preserved. The deprecated `skillbox meta set` command remains available for older scripts and reports `data.deprecated` in JSON.

## Defaults

During initial setup, Skillbox saves the agents it detects in `~/.config/skillbox/config.json`. Use `skillbox config get` to see the current settings. If no agents were detected, specify `--agents` when installing.

- Installs use [user scope](scope.md) by default. `--global` overrides a project default for one install.
- `--agents claude,codex` selects the agents for an install. Without it, Skillbox uses the configured agents.
- Skillbox uses [symlinks on macOS and Linux and copies on Windows](storage.md) by default.

## Install your first skill

Try the [Skillbox guide](../skills/skillbox/SKILL.md) with Codex. Preview the files and destination first. These examples use Bash or Zsh.

```bash
skillbox add --dry-run --agents codex \
  christiananagnostou/skillbox
```

Follow the **Review** link to read the files at that commit. Check **Target** before installing. Codex uses `~/.agents/skills/` by default, which [other agents can read](paths.md). To choose another agent, replace `codex` in both commands.

Replace `COMMIT_SHA` with the full **Commit** value from the preview to install exactly what you reviewed.

```bash
skillbox add --agents codex \
  --revision COMMIT_SHA \
  christiananagnostou/skillbox
skillbox show skillbox
```

For another repository, use `skillbox add owner/repo --list` to see its skills. If it has more than one, use `--skill NAME` to select one.

## Reviewing sources

Check the full repository owner and name or the URL, then review the instructions and any scripts at the source before installing or updating. `--list` shows names only. A branch can change between review and installation. For a specific GitHub revision, use a folder URL of the form `https://github.com/owner/repo/tree/<commit>/skills/<name>`. Future checks and updates will use that same revision.

Use `add --dry-run` to inspect the source and install targets without writing configuration, registering projects, or installing files. The review link opens the selected folder at the resolved GitHub commit. In JSON, `data.plans[]` includes `action`, `source`, `files`, `scripts` (files under a scripts directory), `executables`, and `targets`. A link action reuses the stored version. These labels describe file paths and Git mode bits. Other files can contain commands too.

Pass the full SHA in `--revision <sha>` to a GitHub add or a single-skill update to use that commit once. The original branch stays configured for later checks. A pinned commit URL cannot be redirected with this option. Direct URLs fetch Markdown again when applied and cannot be pinned by Skillbox.

Remote installs, repository listings, checks, and updates contact the source. For GitHub API and raw file requests, Skillbox can authenticate using `GITHUB_TOKEN`, `GH_TOKEN`, or the GitHub CLI. Source locations are saved locally, so keep credentials out of URLs. If you reach GitHub’s API limit, wait until the reset time shown in the error. For anonymous requests, signing in with `gh auth login` also lets Skillbox use the authenticated quota.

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
- skillbox add owner/repo --skill linting --skill formatting
- skillbox add owner/repo --all
- skillbox add https://github.com/org/repo/tree/main/skills/frontend-design

Behavior:

- Uses the GitHub tree API to discover skills.
- A top-level `SKILL.md` uses its frontmatter name or the repository name. Use that name with `--skill`. An explicit `--name` overrides the installation name for a single selected skill.
- Re-adding the same source reuses its installed version. A different source requires another name. See [upgrading existing installs](storage.md).
- Use `--list` to see names without installing. For multiple skills, choose `--skill <name>` (repeatable) or `--all`. These three options are mutually exclusive. If two skills have the same name, select an individual folder URL.
- Includes supporting files and scripts under the selected directory, excluding nested skill directories. A top-level skill can include files throughout the repository. Skillbox generates its own `skill.json`.
- Rejects incomplete tree listings, unsupported entries such as repository symlinks, and downloads that disagree with the GitHub file listing.

### skillbox list

List indexed skills and discovered user skills by scope. Each row shows the name, recorded targets, and source. For GitHub repositories this includes the owner. Direct URLs show the host or the repository for raw GitHub files. Use `--global` for user scope and `--agents` to filter by agent.

`[disabled]` means Skillbox removed the managed installs and retained their targets. `[none recorded]` means the index has no install paths. `[external]` identifies an original directory. `skills/ [legacy]` identifies an older project record for a shared skills folder. The list does not check whether every recorded path is still active.

### skillbox show <name>

Read the stored instructions, source, recorded targets, and top-level supporting files for an indexed skill. Git sources show the recorded branch or revision. For a disabled skill the paths are saved for restoration. In JSON, `subcommands` retains the names of additional Markdown files for compatibility.

### skillbox status

Check the stored skills against their recorded sources. For GitHub, Skillbox compares `SKILL.md` and supporting files, including executable flags on macOS and Linux. Direct URLs track the Markdown alone. Disabled remote skills are checked. Local imports are untracked. A failed check preserves the last successful check time.

The summary counts skills. A skill can have both an upstream update and a missing install. Healthy rows are omitted. In `status --json`, check `data.skills[].installIssues` for paths marked `missing`, `stale`, `modified`, or `conflict`. Missing and stale targets can be refreshed by updating a remote skill. Back up local edits before resolving conflicts. A changed canonical directory fails verification and sets `locallyModified`.

In `status --json`, use `data.skills[].outdated` and `changes` to detect file changes. The compatibility fields `localChecksum` and `remoteChecksum` cover only the Markdown. Check `error` before treating a skill as current.

### skillbox update <name> or skillbox update --all

Preview one skill or all enabled remote skills. Review the source before applying the update.

```bash
skillbox update my-skill --dry-run
skillbox update my-skill
skillbox update --all --dry-run --json
skillbox update --all --project /path/to/repo --dry-run
```

- Supply exactly one name or `--all`. Local and disabled entries are skipped.
- `--dry-run` reads local files and contacts the source without changing the index, backups, or installs. It lists changed paths and affected targets. It does not show file contents or pin the next update to the previewed revision.
- `skillbox update my-skill --diff` implies `--dry-run` and shows a unified text diff, including scripts and removed files. Color terminals highlight additions, removals and line ranges. Set `NO_COLOR=1` for plain text. Binary files, files larger than 256 KiB and very large edits get a notice instead. Check those files separately.
- In JSON, read the plain diff in `data.results[].diff` and the GitHub `revision`. Apply with `skillbox update my-skill --revision <sha>`.
- Updates replace the shared stored files when they change and refresh selected installs as needed. All symlinks see the shared version, even with `--project`. A missing link or stale managed copy can need a refresh even when the stored files are current. See [project scope](scope.md).
- In JSON, `data.results` records a status of `would-update`, `updated`, `unchanged`, `skipped`, or `failed` per skill. Successful checks include `location`, `targets`, and relative paths in `changes.added`, `changes.modified`, and `changes.removed`. Preview counts appear in `data.wouldUpdate`.

### skillbox rollback <name>

Restore the previous local version of one GitHub or URL skill without contacting the source. Requires a file-changing update made with v0.6.0 or later. `show` displays the saved version. Preview the restore with `skillbox rollback my-skill --dry-run`, then run `skillbox rollback my-skill`. Use `--json` for `dryRun`, `restored`, `updatedAt`, `targets`, `disabled`, and the previous GitHub `revision` when known.

This affects all managed targets, including copies in other projects. A disabled skill stays disabled. Local edits block restoration. A successful restore uses up the one saved version and keeps tracking the configured source. [Storage and recovery](storage.md#undoing-an-update) explains when saved files are replaced or discarded.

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

## JSON output

Pass `--json` after the command to write a single JSON object to stdout. Success exits with code 0. Failures, including invalid arguments and partial batch failures, exit with a nonzero code. Check `ok` before reading `data`.

```json
{ "ok": true, "command": "list", "data": { "skills": [] } }
```

```json
{ "ok": false, "command": "show", "error": { "message": "Skill not found: demo" } }
```

The `command` field is the command name, including the subcommand when present (for example, `project inspect`). `--help --json` and `--version --json` return `help` and `version` respectively with matching fields in `data`. Consumers should tolerate additional fields and check optional fields before use.

| Task                    | Command                                 | Result under `data`                                                             |
| ----------------------- | --------------------------------------- | ------------------------------------------------------------------------------- |
| Find names              | `add owner/repo --list`                 | `skills` is an array of names                                                   |
| Inspect a new install   | `add owner/repo --skill NAME --dry-run` | `plans` contains sources, files, scripts, executables, targets and shared paths |
| Inspect the library     | `list`, `show NAME`                     | `skills` for list, individual `source`, `content`, and `installs` for show      |
| Check changes           | `status`                                | `skills`, `outdated`, `upToDate`, `withInstallIssues`, and `failed`             |
| Review an update        | `update NAME --diff`                    | `dryRun`, `wouldUpdate`, and `results` including the text diff when checked     |
| Restore a saved version | `rollback NAME`                         | `restored`, `targets`, `updatedAt`, and the previous `revision` when known      |

For partial failures, `add`, `status`, and `update` include results in `data` alongside `error.message`.
