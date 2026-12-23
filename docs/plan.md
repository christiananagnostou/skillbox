# Skillbox direction

Skillbox should make it easy to answer four questions.

1. **What’s installed?** Show the source, stored instructions, and agent or project paths. Keep a local library that works without a central registry.
2. **What will change?** Show the affected files and destinations before an update. Keep bulk operations explicit. Protect local edits and report incomplete results.
3. **How do I turn it off?** Let people disable a skill across managed targets, restore it, or remove it without touching unrelated files.
4. **How do I undo it?** Restore one verified local version offline, keep current targets and protect edited files.

## Scope

Keep authoring, marketplace discovery, scheduled updates, and script execution outside the CLI. A small command set and reliable JSON output let people use their own editors and automation. Keep existing metadata readable as the CLI gets simpler.

Prefer improvements to source review and recovery from interrupted operations over new commands. Test changes against both linked and copied installs, including older indexes.

## Making Skillbox easy to find

Keep the public npm name, repository owner and supported agents visible together in the README. Lead with the specific tasks people can try, such as reviewing a changed script or restoring an update offline. Keep the output example reproducible using [the README example](testing.md#readme-example). Give each user question a clear heading and a direct answer. Link to the authoritative instructions from npm and GitHub.

When shipping a new capability, check that the [GitHub topics](https://docs.github.com/en/repositories/managing-your-repositorys-settings-and-features/customizing-your-repository/classifying-your-repository-with-topics) and [npm description and keywords](https://docs.npmjs.com/cli/v11/configuring-npm/package-json/#keywords) still describe it accurately. Follow [Google’s guidance for generative search](https://developers.google.com/search/docs/fundamentals/ai-optimization-guide) by publishing original examples and useful answers.

After indexing, check searches such as “Skillbox CLI npm”, “preview Codex skill updates” and “roll back Claude Code skills offline”. Record whether the result identifies this repository, gets the commands right and links to the relevant guide. Compare [GitHub traffic](https://github.com/christiananagnostou/skillbox/graphs/traffic) and [npm downloads](https://www.npmjs.com/package/skillbox) over comparable periods. Treat downloads as installations by people and automated systems combined.

## Reference

- [Commands and JSON](cli.md)
- [Agent directories](paths.md) and [project scope](scope.md)
- [Local storage and upgrades](storage.md)
- [Testing](testing.md) and [releases](npm-release.md)
