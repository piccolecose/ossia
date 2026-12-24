# Working on ossia

## Commands

```sh
mise install                  # Node.js, hk and actionlint
pnpm install
docker compose up -d --wait   # PostgreSQL and MySQL for the store tests
pnpm fix                      # format and fix lint
pnpm check                    # format, lint, types, unused code
pnpm test                     # unit and database tests
pnpm test:e2e                 # real Next.js apps in a browser
MODES=dev pnpm test:e2e       # one of turbopack, webpack, cache, dev
pnpm site                     # ossia.joshghent.com on your computer
pnpm site:deploy              # publish it to Cloudflare
```

## Layout

| Folder | What it does | Runs in |
| --- | --- | --- |
| `src/core` | Config, variant assignment, statistics, reports. No I/O | Anywhere |
| `src/generate` | Reads variants and writes the file that picks one | Command line, `next build` |
| `src/server` | Proxy, `createOssia`, event handler, SQL | Your server |
| `src/browser` | Everything sent to visitors | Browser |
| `src/adapters` | One small file for each database library | Your server |
| `src/dashboard` | Results page | Your server |
| `src/cli` | Commands | Command line |
| `site` | The website. Its docs pages come from `docs/`, and its sample report from `src/cli` | 11ty |

`docs/design.md` explains the main decisions.

## Rules

- `dependencies` stays empty. The parser is bundled into the command line tool and `@piccolecose/ossia/next` only.
- Nothing in `src/server` or `src/browser` may break the page. Record the error and carry on.
- SQL is written once in `store.ts` and must work on all three databases. The table definitions live once in `src/server/tables.ts`.
- A `Problem` says what went wrong, and its `fix` says what to do.
- Test behaviour through the public API. When fixing a bug, write the failing test first.
- Comments explain why. If one explains what, rename something instead.
- Docs use short sentences and everyday words. Update them in the same change.
- Commit messages and pull request titles follow [Conventional Commits](https://www.conventionalcommits.org). Releases are made from them, so don't edit `CHANGELOG.md` or the version.
