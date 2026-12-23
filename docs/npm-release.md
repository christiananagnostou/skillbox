# Releasing Skillbox

Publishing a GitHub Release starts [release.yml](../.github/workflows/release.yml). The workflow builds from the tagged source and publishes the public `skillbox` package to npm with provenance.

## Publisher setup

Prefer [npm trusted publishing](https://docs.npmjs.com/trusted-publishers/) with GitHub Actions. Configure the [package settings](https://www.npmjs.com/package/skillbox/access) for owner `christiananagnostou`, repository `skillbox`, workflow `release.yml`, no environment, and direct `npm publish`. Use a GitHub-hosted runner with Node.js 22.14+ and npm 11.5.1+.

The publish job needs `contents: read` and `id-token: write`. The existing workflow also accepts the `NPM_TOKEN` Actions secret for token-based publishing. Keep credentials out of the repository, release notes, and logs.

## Release checklist

1. Bump the version in `package.json` and `package-lock.json`. Update the CLI reference, agent guide, and migration notes as needed.
2. Run the [release checks and smoke test](testing.md). Review the contents of `npm pack --dry-run`. The optional Release Preview workflow runs a publish dry run.
3. Merge the tested PR. Publish a GitHub Release at its merge commit with the matching tag, such as `v0.4.0`. Include any breaking changes and migration commands.
4. Check the Release workflow and verify both `npm view skillbox@<version> version` and `npm view skillbox dist-tags`. Test a clean install from the registry.

If publication fails, check the registry before retrying. If the version is absent, correct the publisher settings and rerun the failed job. Publish pending versions in ascending order so `latest` points to the intended release.
