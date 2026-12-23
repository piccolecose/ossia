# ossia

**A/B test React components in Next.js with your own database.**

Copy `Hero.tsx` to `Hero_A.tsx` and `Hero_B.tsx`, change B, and half your visitors see it. Imports stay the same. Results go into your own PostgreSQL, MySQL or SQLite database, and a report tells you which variant did better.

There is no service to sign up for, and nothing else is installed. ossia adds about 1 KB to a page.

> In sheet music, an _ossia_ is an alternative passage printed alongside the original.

[Get started](docs/getting-started.md) · [Your first test](docs/first-test.md) · [Documentation](docs/index.md) · [Commands](docs/cli.md)

## Quick start

In a Next.js 16 project that uses the App Router:

```sh
npm install ossia
npx ossia init
npx drizzle-kit generate && npx drizzle-kit migrate
npx ossia split src/components/Hero.tsx --goal signup
```

`init` lists the files it will change, and asks before touching them. It uses the database client you already have. The third command creates three tables. It's for Drizzle, and `init` prints the right one for [Prisma or plain SQL](docs/databases.md).

Now edit `Hero_B.tsx`, and record the goal where it happens:

```ts
import { track } from '@/ossia.server'

await track('signup')
```

Deploy, then read the results at `/ossia` on your site, or from your computer:

```console
$ npx ossia report hero --url https://example.com
hero v1 · finished 2026-12-18

              A        B
People    1,489    1,511
signup      181      250
Rate     12.16%   16.55%

Difference         +4.39 points (95% interval +1.88 to +6.89)
Odds B is better   over 99.9%
Expected loss      under 0.01 points if you choose B
Suggested          B

$ npx ossia promote hero B
```

[Your first test](docs/first-test.md) explains each step.

## Everyday commands

| Command | Use it to |
| --- | --- |
| `ossia split <file>` | Start testing a component |
| `ossia report [test]` | See results. Add `--url` for your live site |
| `ossia promote <test> B` | Keep a variant and delete the other |
| `ossia plan` | See how small a change your traffic can detect |
| `ossia check` | Fail CI if generated files are out of date |
| `ossia doctor` | Find out why something isn't working |

Add `--json` to any of them for output that programs can read.

## Why ossia?

- **Tests are ordinary files.** Each variant is a normal component that you can lint, type check and review. Finishing a test leaves one ordinary file.
- **It never breaks a page.** If the database is down, visitors still get their variant. Only the measurement is lost.
- **It works with modest traffic.** Tests run for a fixed time and always end with a plain answer: the difference, the odds and the risk.
- **Visitors stay private.** ossia uses one first-party cookie, stores hashed IDs, and deletes individual rows once tests finish. It's built to need [no consent banner in the UK, France or California](docs/privacy.md#do-i-need-a-consent-banner).
- **It can be locked down.** Give ossia [its own database user](docs/databases.md#extra-security-a-user-for-ossia), and it can't see the rest of your data.

Try something else if you need more than two variants, visual editing or targeting by audience.

## For coding agents

The package includes its own documentation in `node_modules/ossia/docs`, and a skill you can copy into your project:

```sh
mkdir -p .claude/skills && cp -r node_modules/ossia/skills/ossia .claude/skills/
```

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md). ossia is available under the [MIT licence](LICENSE).
