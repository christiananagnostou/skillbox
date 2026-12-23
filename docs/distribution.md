# Installing and verifying Skillbox

The [skillbox npm package](https://www.npmjs.com/package/skillbox) ships the Node.js CLI from [christiananagnostou/skillbox](https://github.com/christiananagnostou/skillbox). Use Node.js 22.12 or later.

```bash
npm install -g skillbox
skillbox --version
skillbox --help
```

Installing the CLI leaves existing skills in place. To update the CLI, run the install command again. To select a release, append the version, for example `npm install -g skillbox@1.0.0`.

## How do I check the package source?

Compare the package’s `gitHead` with the commit on its [GitHub release](https://github.com/christiananagnostou/skillbox/releases). Follow the provenance link on npm to see the publishing workflow.

```bash
npm view skillbox@1.0.0 version repository.url gitHead dist.attestations
```

For a local check, use an empty directory and a current npm CLI.

```bash
npm install --ignore-scripts skillbox@1.0.0
npm audit signatures
```

The [release workflow](npm-release.md) publishes the CLI from GitHub Actions. Review third-party skills separately before giving them to an agent.
