# Skillbox Agent Guide

This file is for agentic coding tools operating in this repo. Keep output deterministic, prefer JSON modes, and follow existing conventions.

## Build, Lint, Format, Test

Use Node.js 22.12 or later and npm. The project pins the development runtime in `.nvmrc` and uses Oxc for linting and formatting.

### Install

```bash
npm ci --ignore-scripts
```

### Build

```bash
npm run build
```

### Lint

```bash
npm run lint
npm run lint:fix
npm run lint:ci
```

### Format

```bash
npm run format
npm run format:check
```

### Tests

```bash
npm test           # Run all tests
npm run test:watch # Watch mode
npm run test:ci    # Build and run the suite with JUnit output
npm run test:package # After a build, install and exercise the npm tarball
```

Use temporary homes for CLI tests. The [test guide](docs/testing.md) covers fixtures and package checks. Do not run test installs against personal agent directories.

Run a single test file:

```bash
npx vitest run tests/integration/add.test.ts
```

Run tests matching a pattern:

```bash
npx vitest run -t "config"
```

## Code Style Guidelines

### Language and Runtime

- TypeScript, ES modules, Node.js.
- Use async/await for I/O; avoid synchronous filesystem calls.

### Imports

- Use named imports and explicit module paths.
- Group imports: built-ins, external deps, local modules.
- Keep type-only imports with `import type`.

### Formatting

- Use oxfmt via `npm run format`.
- Target print width is 100.
- Use double quotes in TypeScript files (oxfmt default).

### Types

- Prefer explicit return types on exported functions.
- Avoid `any`; use narrow unions and helper types.
- Use `type` for aliases; use `interface` only when extending public shapes.

### Naming

- Files: kebab-case for new modules under `src/lib` or `src/commands`.
- Functions: verb-first (`loadConfig`, `resolveRuntime`).
- Constants: `camelCase` for values, `UPPER_SNAKE` only for compile-time constants.

### Error Handling

- Use `handleCommandError` for CLI command errors.
- Return JSON errors when `--json` is set.
- Throw `Error` with clear, user-facing messages.

### CLI Patterns

- Commands should support `--json` output.
- Use `src/lib/output.ts` for terminal output and `src/lib/source-grouping.ts` for list, status, and update grouping.
- Keep the [v1 JSON contract](docs/cli.md#json-output) stable. Keep terminal colors, progress and onboarding text out of JSON.

### Data and Paths

- Config and indexes live in `~/.config/skillbox/`.
- Canonical skills live in `~/.config/skillbox/skills/<name>/`.
- Use `src/lib/paths.ts` for all path resolution.

### Project Scoping

- The default config sets `defaultScope` to `user`. A `project` setting changes the default, and `--global` selects user scope for one install.
- Use `resolveRuntime` and `ensureProjectRegistered` to resolve scope.
- Use `buildProjectAgentPaths` for agent path overrides. Keep [agent directories](docs/paths.md) in sync with `src/lib/agents.ts`. Preserve recorded legacy paths and deduplicate shared targets.
- Keep previews free of filesystem writes, including onboarding, project registration, indexes and backups.

### Parsing and Metadata

- Skill metadata is stored in `skill.json` alongside `SKILL.md`.
- Use `parseSkillMarkdown` and `buildMetadata` when generating skills.

### JSON Output

- All JSON responses must include `ok` and `command` fields.
- For errors, include `{ error: { message } }`.

### CI Notes

- CI runs lint, formatting, a build and tests on Linux with Node 22, 24 and LTS. The packed CLI lifecycle also runs on macOS and Windows.
- Add new scripts to `package.json` and keep CI in sync.

## Repository Conventions

- Avoid new tooling unless required.
- Keep the README, `docs/`, and `skills/skillbox/SKILL.md` aligned with CLI behavior.

## Cursor / Copilot Rules

- None found in `.cursor/rules/`, `.cursorrules`, or `.github/copilot-instructions.md`.
