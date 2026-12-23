# Getting started

You need Next.js 16 with the App Router (and `proxy.ts`, not the older `middleware.ts`), Node.js 22.13 or later, and a PostgreSQL, MySQL or SQLite database.

## 1. Add ossia to your project

```sh
npm install ossia
npx ossia init
```

`init` lists its changes and asks before making them:

| File | Purpose |
| --- | --- |
| `ossia.json` | Your goals and tests |
| `src/ossia.server.ts` | Connects ossia to your database |
| `src/proxy.ts` | Gives each visitor an ID |
| `src/app/api/ossia/route.ts` | Receives events from the browser |
| `src/app/ossia/page.tsx` | Shows results, at `/ossia` |
| `next.config.ts` | Keeps generated files up to date |

It won't rewrite an existing `proxy.ts`. It prints the code to add instead.

## 2. Give ossia its own corner of your database

```sh
npx ossia database --apply
```

This uses your `DATABASE_URL` to create a user called `ossia`, with a schema of its own. ossia can't read your other tables, and you have no migrations to run, because it creates its own three tables.

The command prints an `OSSIA_DATABASE_URL`. Put it in `.env.local`, then check everything:

```sh
npx ossia doctor
```

Leave out `--apply` to see the SQL and run it yourself. With SQLite, or to keep the tables among your own, [share your database](databases.md#sharing-your-database) instead.

## 3. Run a test

[Your first test](first-test.md) goes through one from start to finish.
