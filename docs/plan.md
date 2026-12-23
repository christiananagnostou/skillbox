# Skillbox direction

Skillbox should make it easy to answer three questions.

1. **What’s installed?** Show the source, stored instructions, and agent or project paths. Keep a local library that works without a central registry.
2. **What will change?** Show the affected files and destinations before an update. Keep bulk operations explicit. Protect local edits and report incomplete results.
3. **How do I turn it off?** Let people disable a skill across managed targets, restore it, or remove it without touching unrelated files.

## Scope

Keep authoring, marketplace discovery, scheduled updates, and script execution outside the CLI. A small command set and reliable JSON output let people use their own editors and automation. Keep existing metadata readable as the CLI gets simpler.

Prefer improvements to source review and recovery from interrupted operations over new commands. Test changes against both linked and copied installs, including older indexes.

## Reference

- [Commands and JSON](cli.md)
- [Agent directories](paths.md) and [project scope](scope.md)
- [Local storage and upgrades](storage.md)
- [Testing](testing.md) and [releases](npm-release.md)
