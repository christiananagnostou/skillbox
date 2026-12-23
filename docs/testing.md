# Testing Skillbox

Use Node.js 22.12 or newer. To work on the CLI, clone [christiananagnostou/skillbox](https://github.com/christiananagnostou/skillbox) and enter the repository. Run `nvm use` if you use nvm. After installing dependencies, `npm run dev --silent -- --help` builds and runs the local CLI.

Run these checks from the repository root.

```bash
npm ci --ignore-scripts
npm run lint:ci
npm run format:check
npm run test:ci
npm run test:package
```

The test script builds the CLI and writes a JUnit report. Use `npm test` for a shorter report. The integration suite runs in temporary homes with GitHub and direct URL responses supplied by [mock-fetch.mjs](../tests/helpers/mock-fetch.mjs).

The package check installs the npm tarball in a temporary directory and runs commands against fixtures in an isolated home. CI runs this lifecycle on Linux, Intel macOS, and Windows. On Apple Silicon, run `npm run test:package` after building to check the ARM64 package lifecycle locally. The full integration suite runs on Linux with Node 22, 24, and the current LTS release.

## README example

The [README diff](../README.md#review-an-update) shows two lines from a simulated GitHub update. Only `scripts/log.sh` changes. The new command omits merge commits. Run this POSIX shell example after `npm run build` to see the source, commit and full target path alongside the diff.

```bash
(
  set -eu
  cli="$PWD/dist/cli.js"
  export NODE_OPTIONS="--import=$PWD/tests/helpers/mock-fetch.mjs"
  export GITHUB_TOKEN=fixture
  HOME="$(mktemp -d)"
  export HOME
  cd "$HOME"
  mkdir .claude
  "$cli" add demo/changelog --agents claude
  SKILLBOX_TEST_FILES=changed "$cli" update changelog --diff
)
```

```diff
--- a/scripts/log.sh
+++ b/scripts/log.sh
@@ -1,2 +1,2 @@
 #!/bin/sh
-git log --oneline
+git log --oneline --no-merges
```

## Manual smoke test

Run the whole block in a POSIX shell. It uses the compiled CLI and a temporary home. The fixtures simulate an upstream script edit, a new binary, and a removed reference while `SKILL.md` stays the same.

```bash
(
  set -eu
  HOME="$(mktemp -d)"
  export HOME
  export GITHUB_TOKEN=fixture
  export NODE_OPTIONS="--import=$PWD/tests/helpers/mock-fetch.mjs"
  cli="$PWD/dist/cli.js"
  mkdir -p "$HOME/.codex"
  cd "$HOME"
  "$cli" --version
  "$cli" add demo/tools --list
  "$cli" add demo/tools --skill tool --agents codex --dry-run
  "$cli" add demo/tools --skill tool --agents codex
  "$cli" list
  "$cli" show tool
  export SKILLBOX_TEST_FILES=changed
  "$cli" status
  cp .config/skillbox/index.json before.json
  "$cli" update tool --diff
  cmp before.json .config/skillbox/index.json
  test -f .agents/skills/tool/references/old.txt
  "$cli" update tool --json
  test -f .agents/skills/tool/assets/new.bin
  test ! -e .agents/skills/tool/references/old.txt
  "$cli" update --all --dry-run
  "$cli" rollback tool --dry-run
  SKILLBOX_TEST_OFFLINE=1 "$cli" rollback tool
  test -f .agents/skills/tool/references/old.txt
  test ! -e .agents/skills/tool/assets/new.bin
  "$cli" disable tool
  test ! -e .agents/skills/tool
  "$cli" enable tool
  test -f .agents/skills/tool/SKILL.md
  "$cli" remove tool
  "$cli" list
)
```

Expect an outdated skill, three previewed file changes, one update, then no pending changes. Rollback restores the removed file offline. The last list should be empty.

## Regression coverage

- [Selection and previews](../tests/integration/preview.test.ts) cover explicit bulk actions, nested skills, changed supporting files, incomplete downloads, and project scope. Test both copy and symlink modes when changing sync.
- [Integration tests](../tests/integration/) cover direct URLs, local import, agent filters, first-run configuration, project overrides, conflict handling, legacy backups, and partial failures. Keep JSON errors machine-readable and check exit codes.
- For a live check, use a disposable home and project. Follow [Install your first skill](cli.md#install-your-first-skill). Check the stored source and selected agent paths, then preview an update. Never use personal skill folders for removal tests.
- Before releasing, install the result of `npm pack` under a temporary prefix and repeat the smoke test using its `node_modules/.bin/skillbox` executable.
