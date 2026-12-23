# Contributing

Thanks for helping. For anything bigger than a fix, open an issue first so we can agree on the approach.

You need [mise](https://mise.jdx.dev), pnpm and Docker. Then:

```sh
mise install          # Node.js, hk and actionlint
pnpm install
hk install --mise     # format and lint when you commit
```

[AGENTS.md](AGENTS.md) has the commands, layout and rules, which are the same for people and coding agents.

Before you open a pull request, run `pnpm fix && pnpm check && pnpm test && pnpm test:e2e`.

## Reporting a security problem

Please don't open a public issue. Use "Report a vulnerability" on the repository's Security tab.

## Commits

Merges are squashed, and the pull request's title becomes the commit message. Write it as a [Conventional Commit](https://www.conventionalcommits.org), such as `fix: keep the visitor ID after signing in`. CI checks it.

## Releasing

[release-please](https://github.com/googleapis/release-please) keeps a pull request open with the next version and changelog, worked out from the commit messages. Merge it to publish to npm. `fix` makes a patch release, `feat` a minor one. Before 1.0, a breaking change (`feat!`) is a minor one too.
