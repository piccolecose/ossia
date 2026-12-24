# Getting started

You need Next.js 16 with the App Router (and `proxy.ts`, not the older `middleware.ts`), Node.js 22.13 or later, and a PostgreSQL, MySQL or SQLite database.

## 1. Add ossia to your project

```sh
npm install @piccolecose/ossia
npx ossia init
```

`init` asks three questions first. Press Enter to skip any of them:

- Who may see results. It asks this when your app uses better-auth or Clerk, and lets in people with those emails once they have confirmed them. The emails go in `OSSIA_OPERATOR_EMAILS` in `.env.local`. Set the same value where your app runs.
- Which component to test first, and what it should get more of. `init` then does what [`split`](cli.md#split-file) does.

Then it lists its changes and asks before making them:

| File | Purpose |
| --- | --- |
| `ossia.json` | Your goals and tests |
| `src/ossia.server.ts` | Connects ossia to your database |
| `src/proxy.ts` | Gives each visitor an ID |
| `src/app/api/ossia/route.ts` | Receives events from the browser |
| `src/app/ossia/page.tsx` | Shows results, at `/ossia` |
| `next.config.ts` | Keeps generated files up to date |
| Your database schema | Three tables for ossia |

ossia uses the database client your app already has. If `init` can't find it, it tells you which line to change. If you already have a `proxy.ts`, `init` renames your function to `appProxy` and runs it from `ossiaProxy`, so tests that import `proxy` keep working. Check its `matcher` afterwards: it has to include every page with a test, and `/api/ossia`. Your function now runs on those pages too, so a check such as `startsWith('/account')` also catches `/account-takeover`. `init` points these out.

## 2. Create the tables

Run the command that `init` prints. For Drizzle, that's:

```sh
npx drizzle-kit generate && npx drizzle-kit migrate
```

Then check everything:

```sh
npx ossia doctor
```

For extra security, we recommend giving ossia [its own database user](databases.md#extra-security-a-user-for-ossia), which can't see the rest of your data. You can do that now or later.

## 3. Run a test

[Your first test](first-test.md) goes through one from start to finish.

You probably [don't need a consent banner](privacy.md#do-i-need-a-consent-banner) for this. Do add a line to your privacy page, and a way to opt out.
