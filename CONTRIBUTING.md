# Contributing

Thanks for helping. For anything bigger than a fix, open an issue first so we can agree on the approach.

You need Node.js 22.18 or later, pnpm and Docker. [AGENTS.md](AGENTS.md) has the commands, layout and rules, which are the same for people and coding agents.

Before you open a pull request, run `pnpm fix && pnpm check && pnpm test && pnpm test:e2e`.

## Reporting a security problem

Please don't open a public issue. Use "Report a vulnerability" on the repository's Security tab.

## Releasing

1. Update `version` in `package.json` and `CHANGELOG.md`, and merge.
2. Create a GitHub release with the tag `v<version>`. The release workflow publishes to npm.
