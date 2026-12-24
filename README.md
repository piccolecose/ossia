<div align="center">
<h1 align="center">
  <img src="docs/public/logo.svg" alt="" width="160" height="160" /><br>
  ossia
</h1>

<p>
  <a href="https://www.npmjs.com/package/@piccolecose/ossia"><img alt="npm" src="https://img.shields.io/npm/v/@piccolecose/ossia"></a>
  <a href="https://github.com/piccolecose/ossia/actions/workflows/ci.yml"><img alt="CI" src="https://github.com/piccolecose/ossia/actions/workflows/ci.yml/badge.svg"></a>
  <img alt="No dependencies" src="https://img.shields.io/badge/dependencies-0-brightgreen">
  <a href="LICENSE"><img alt="MIT licence" src="https://img.shields.io/npm/l/@piccolecose/ossia"></a>
</p>

<p><b>A/B test React components in Next.js with your own database.</b></p>

<p align="center">
  <a href="https://ossia.joshghent.com">Website</a> •
  <a href="docs/getting-started.md">Getting started</a> •
  <a href="docs/first-test.md">Your first test</a> •
  <a href="docs/index.md">Documentation</a> •
  <a href="docs/cli.md">Commands</a>
</p>
</div>

## What is it?

Copy `Hero.tsx` to `Hero_B.tsx`, change it, and half your visitors see it. Imports stay the same. Results go into your own PostgreSQL, MySQL or SQLite database, and a report tells you which variant did better.

- **Tests are ordinary files.** Each variant is a normal component that you can lint, type check and review. Finishing a test leaves one ordinary file.
- **It never breaks a page.** If the database is down, visitors still get their variant. Only the measurement is lost.
- **It works with modest traffic.** Tests run for a fixed time and always end with a plain answer: the difference, the odds and the risk.
- **Visitors stay private.** ossia uses one first-party cookie, stores hashed IDs, and deletes individual rows once tests finish. It's built to need [no consent banner in the UK, France or California](docs/privacy.md#do-i-need-a-consent-banner).
- **It can be locked down.** Give ossia [its own database user](docs/databases.md#extra-security-a-user-for-ossia), and it can't see the rest of your data.

ossia is a library that runs inside your app. There is no server to host, no account to make, and nothing is sent anywhere else. ossia adds about 1 KB to a page.

Try something else if you need more than two variants, visual editing or targeting by audience.

> In sheet music, an _ossia_ is an alternative passage printed alongside the original.

## Demo

From your computer:

<img src="docs/images/report.png" width="760" alt="The report for a finished test. 12.16% of people who saw A signed up, and 16.55% of those who saw B. The odds that B is better are over 99.9%, so B is suggested.">

And at `/ossia` on your site, for people you allow:

<img src="docs/images/dashboard.png" width="760" alt="The results page at /ossia. It shows 1,489 people saw A and 1,511 saw B, signup rates of 12.16% and 16.55%, and suggests B.">

## Quick start

You need a Next.js 16 project that uses the App Router.

### Install ossia

```sh
npm install @piccolecose/ossia
npx ossia init
```

`init` asks who may see results and which component to test first. Then it lists the files it will change, and asks before touching them. It uses the database client you already have.

### Create the tables

```sh
npx drizzle-kit generate && npx drizzle-kit migrate
```

This creates three tables. It's for Drizzle, and `init` prints the right command for [Prisma or plain SQL](docs/databases.md).

### Split a component

```sh
npx ossia split src/components/Hero.tsx --goal signup
```

Now edit `Hero_B.tsx`.

Or skip the command. While `next dev` runs, copy `Hero.tsx` to `Hero_B.tsx`, and ossia starts the test for you.

### Record the goal

Call `track` where the goal happens:

```ts
import { track } from '@/ossia.server'

await track('signup')
```

### Read the results and keep the winner

Deploy, then read the results at `/ossia` on your site or from your computer:

```sh
npx ossia report hero --url https://example.com
npx ossia promote hero B
```

[Your first test](docs/first-test.md) explains each step.

## Commands

| Command | Use it to |
| --- | --- |
| `ossia split <file>` | Start testing a component |
| `ossia report [test]` | See results. Add `--url` for your live site |
| `ossia promote <test> B` | Keep a variant and delete the other |
| `ossia plan` | See how small a change your traffic can detect |
| `ossia check` | Fail CI if generated files are out of date |
| `ossia doctor` | Find out why something isn't working |

Add `--json` to any of them for output that programs can read. [All commands](docs/cli.md).

## Full documentation

The [documentation](docs/index.md) covers [production](docs/production.md), [goals](docs/goals.md), [reading results](docs/results.md), [privacy](docs/privacy.md) and [fixing problems](docs/troubleshooting.md).

## For coding agents

The package includes its own documentation in `node_modules/@piccolecose/ossia/docs`, and a skill you can copy into your project:

```sh
mkdir -p .claude/skills && cp -r node_modules/@piccolecose/ossia/skills/ossia .claude/skills/
```

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md). ossia is available under the [MIT licence](LICENSE).
