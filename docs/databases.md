# Databases

ossia works with PostgreSQL, MySQL 8 and SQLite. It keeps everything in three tables: `ossia_tests`, `ossia_enrolments` and `ossia_events`.

## Use the client you have

Pass ossia the database client your app already uses. This is what `init` sets up:

```ts
import { fromDrizzle } from '@piccolecose/ossia/drizzle'
import { db } from '@/db'

export const ossia = createOssia({ config, database: fromDrizzle(db) })
```

| You use | Adapter |
| --- | --- |
| Drizzle | `fromDrizzle(db)` from `@piccolecose/ossia/drizzle` |
| Prisma 7 | `fromPrisma(prisma, 'postgres')` from `@piccolecose/ossia/prisma` |
| `pg` or `postgres` | `fromPg(pool)` from `@piccolecose/ossia/pg` |
| `mysql2` | `fromMysql(pool)` from `@piccolecose/ossia/mysql` |
| `node:sqlite` or `better-sqlite3` | `fromSqlite(db)` from `@piccolecose/ossia/sqlite` |

You create the tables with your own migrations. `init` adds them to your Drizzle or Prisma schema, or writes `ossia.sql`, and prints the command to run. `npx ossia schema` shows them.

For anything else, write a function that runs a query:

```ts
import type { Database } from '@piccolecose/ossia'

const database: Database = {
  dialect: 'postgres',
  // `sql` uses ? for parameters. Return the rows, or an empty array.
  query: async (sql, params) => …,
}
```

## Extra security: a user for ossia

We recommend this for production. ossia connects as its own database user, which can only use a schema of its own. Even a serious mistake in ossia couldn't read or change your data. ossia creates its own tables there, so you have no migrations to run.

```sh
npx ossia init --own-user
npx ossia database --apply
```

The first command writes the code below, or shows you what to change if ossia is already set up. The second creates the user and schema with your `DATABASE_URL`, and prints an `OSSIA_DATABASE_URL` for `.env.local`. Leave out `--apply` to see the SQL and run it yourself.

```ts
import { fromPg } from '@piccolecose/ossia/pg'
import { createOssia, ownDatabase } from '@piccolecose/ossia/server'
import postgres from 'postgres'

export const ossia = createOssia({
  config,
  database: ownDatabase((url) => fromPg(postgres(url, { max: 3 }))),
})
```

Good to know:

- Switch between tests. Results don't move to the new schema.
- `DATABASE_URL` needs permission to create users and schemas. If yours can't, ask whoever runs the database to run the SQL.
- ossia opens up to three connections for each copy of your app.
- In MySQL, a schema and a database are the same thing, so ossia gets its own database on the same server.
- If MySQL refuses the password without encryption, add `?ssl={}` to the address, or `?allowPublicKeyRetrieval=true` on a network you trust.
- SQLite has no users, so this isn't available there.

## Row-level security

If every table in your database has row-level security, give ossia's tables a policy too. They hold totals and hashed IDs, not your customers' data, so your app's user can use every row. In PostgreSQL, with `app` as that user:

```sql
alter table ossia_enrolments enable row level security;
alter table ossia_events enable row level security;
alter table ossia_tests enable row level security;
create policy app_all on ossia_enrolments to app using (true) with check (true);
create policy app_all on ossia_events to app using (true) with check (true);
create policy app_all on ossia_tests to app using (true) with check (true);
```

With Drizzle, add `.enableRLS()` to each table in the schema file `init` wrote, and put the policies in a migration from `drizzle-kit generate --custom`. Or skip all this with [a user for ossia](#extra-security-a-user-for-ossia), which keeps its tables in a schema of their own.

## Load

ossia writes one row when someone first sees a test, and one for each goal. Showing a page needs no query.

Events have 2 seconds to be saved. If the database is slow or down, ossia logs the error and carries on. The browser tries twice more.

## Commands

`report`, `stop`, `prune` and `doctor` connect with `OSSIA_DATABASE_URL`, or `DATABASE_URL` if that isn't set. They read the environment, `.env.local` and `.env`, and use a driver your project already has. You can also pass `--database <url>`.
