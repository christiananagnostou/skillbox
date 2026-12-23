# Releasing Skillbox

Publishing a GitHub Release starts [release.yml](../.github/workflows/release.yml). The workflow builds from the tagged source and publishes the public `skillbox` package to npm with provenance.

## Publisher setup

Skillbox uses [npm trusted publishing](https://docs.npmjs.com/trusted-publishers/) with GitHub Actions. The [package settings](https://www.npmjs.com/package/skillbox/access) authorize owner `christiananagnostou`, repository `skillbox`, workflow `release.yml`, no environment, and direct `npm publish`. If you rename the repository or workflow, update the trusted publisher before releasing.

The publish job needs a GitHub-hosted runner with Node.js 22.14+, npm 11.5.1+, `contents: read`, and `id-token: write`. npm exchanges the workflow identity for a short-lived credential. There is no npm publish token to store or rotate.

## Release checklist

1. Bump the version in `package.json` and `package-lock.json`. Update the CLI reference, agent guide, and migration notes as needed.
2. Run the [release checks and smoke test](testing.md). Review the contents of `npm pack --dry-run`. The optional Release Preview workflow runs a publish dry run.
3. Merge the tested PR. Publish a GitHub Release at its merge commit with the matching tag, such as `v0.4.0`. Include any breaking changes and migration commands.
4. Check the Release workflow and verify `npm view skillbox@<version> version gitHead dist.attestations` and `npm view skillbox dist-tags`. Test a clean install from the registry.

After a successful publish, allow a few minutes for the registry and download caches to refresh. A temporary 404 can occur during this window. If the job failed and the version is absent, check the publisher settings and rerun the failed job. Publish pending versions in ascending order so `latest` points to the intended release.
