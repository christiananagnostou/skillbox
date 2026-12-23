# User and project scope

Skillbox installs into user-level agent directories by default. To install into the current project, run `skillbox config set --default-scope project` and then run `skillbox add` inside the project. The `--global` flag overrides that setting for a single install. Restore the default with `skillbox config set --default-scope user`.

Use `--agents claude,codex` to select agents. Some agents share an [install path](paths.md). Other agents may also read that directory. Skillbox uses detected agents on first run. If it detects none, specify `--agents` or set a default agent before installing.

## Shared versions

Each name has one canonical directory at `~/.config/skillbox/skills/<name>/`. Adding the same source to another project reuses the installed version. Choose a different `--name` to keep a second source or an independent copy.

- `update --all --project <path>` selects skills recorded in that project and refreshes their canonical files. All symlinks to those files see the change immediately. Only copies selected by the command are refreshed.
- `project sync <path>` restores missing managed installs and refreshes unchanged managed copies. It skips disabled skills and original folders discovered by import.
- `remove <name> --project <path>` removes only that project's managed installs. Other projects and the canonical store stay in place.
- `disable <name>` and `enable <name>` apply across scopes.

## Project paths

The project root is the enclosing Git repository or the current directory when there is no repository. Skillbox records project roots and agent path overrides in `~/.config/skillbox/projects.json`. The skill index records installs.

`skillbox project add ./app --agent-path claude=tools/skills` resolves the override relative to `./app`. Custom paths must stay inside the project. Repeat the flag for additional targets.
