# Skill storage and ownership

Skillbox keeps one canonical directory at `~/.config/skillbox/skills/<name>/`. The skill index at `~/.config/skillbox/index.json` tracks each installed path and its mode.

| Mode       | Behavior                                                                                                                                                                     |
| ---------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `symlink`  | Default on macOS and Linux. Skillbox verifies the link points at the expected canonical skill before unlinking it.                                                           |
| `copy`     | Default on Windows. Skillbox records a checksum of the installed directory, including supporting files. Local changes block removal and replacement.                         |
| `external` | An original folder discovered by `import --global` or `project add`. Sync skips it, disable refuses to remove it, and remove forgets the record while preserving the folder. |

Use `skillbox config set --install-mode copy` or `skillbox config set --install-mode symlink` for new installations. Existing managed installs retain their mode.

## Conflicts

Skillbox checks the target against the agent and scope recorded for it. Existing files, foreign links, unexpected directories, and symlinked parent directories block installation. A conflicting target fails the command. Back up the files and move the conflicting directory aside or use a different skill name.

A new install records a checksum of the entire canonical directory. If you edit those files directly, restore the original files before updating or removing the skill. To keep a personal version, copy the directory elsewhere first.

## Undoing an update

When an update replaces a stored skill, Skillbox moves the old directory to `~/.config/skillbox/rollback/<name>/<checksum>/`. A later replacement discards the earlier saved version after recording the new one. Previewing, refreshing a missing link, updating an unchanged skill, and disabling it all preserve the saved version. A full removal deletes the verified saved version. Legacy backups are separate.

`skillbox rollback <name>` checks the saved directory, the active version, and each managed path before restoring files. It preserves current targets and metadata labels. It skips external paths and leaves disabled skills disabled. If refreshing a copy fails after the stored version changes, resolve the path problem and retry rollback. The saved version is consumed after a successful restore. You can review a later update with `skillbox update <name> --diff`.

## Upgrading from 0.3.7

Older indexes can include paths that were skipped during installation. A real agent directory without a recorded copy checksum is unverifiable. Move it aside before asking Skillbox to recreate or remove that install. Existing links to the correct canonical directory at a valid agent path are recognized. Older compatibility links in Claude’s folder for OpenCode, Cursor, and Amp can be removed when verified. Skillbox no longer recreates those extra links.

Older skills have a checksum for `SKILL.md` alone. Skillbox checks it against the installed markdown and metadata. If the directory contains additional files, the first update that replaces stored files, metadata edit, or full removal saves a verified copy under `~/.config/skillbox/backups/`. The result includes the backup path. Review these backups before deleting them manually.

An older Git skill installed as `root` keeps its source and install paths. To keep using it, run `skillbox update root`. To switch to the declared name, inspect `skillbox show root --json` and `skillbox add owner/repo --list`. Install the new name using `skillbox add owner/repo --skill declared-name --name declared-name` with the same agents and scopes. Check the new install before running `skillbox remove root`. Older scripts can still reapply tags or categories with the deprecated `skillbox meta set` command.
