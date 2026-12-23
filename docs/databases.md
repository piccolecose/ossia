# Databases

ossia works with PostgreSQL, MySQL 8 and SQLite. It keeps everything in three tables: `ossia_tests`, `ossia_enrolments` and `ossia_events`.

## A user and schema for ossia

This is the recommended setup, and what `init` writes for PostgreSQL and MySQL:

```ts
import { fromPg } from 'ossia/pg'
import { createOssia, ownDatabase } from 'ossia/server'
import postgres from 'postgres'

export const ossia = createOssia({
  config,
  database: ownDatabase((url) => fromPg(postgres(url, { max: 3 }))),
})
```

`ownDatabase` connects with `OSSIA_DATABASE_URL` when it's first needed, and creates the tables. `npx ossia database` makes the user:

- It can use its own schema and nothing else, so a mistake in ossia can't touch your data.
- Your migrations don't include ossia's tables, whichever ORM you use.
- To remove every trace, drop the schema and the user.

In MySQL, a schema and a database are the same thing, so ossia gets its own database on the same server.

The administrator in `DATABASE_URL` needs permission to create users and schemas. If yours can't, ask whoever runs the database to run the SQL that `npx ossia database` prints.

ossia opens up to three connections for each copy of your app. If MySQL refuses the password without encryption, add `?ssl={}` to the address, or `?allowPublicKeyRetrieval=true` on a network you trust.

## Sharing your database

Run `npx ossia init --shared` to put the tables among your own. SQLite always works this way, because it has no users. ossia then uses your client, and you create the tables with your own migrations. `init` adds them to your Drizzle or Prisma schema, or writes `ossia.sql`, and prints the command to run. `npx ossia schema` shows them.

| You use | Adapter |
| --- | --- |
| Drizzle | `fromDrizzle(db)` from `ossia/drizzle` |
| Prisma 7 | `fromPrisma(prisma, 'postgres')` from `ossia/prisma` |
| `pg` or `postgres` | `fromPg(pool)` from `ossia/pg` |
| `mysql2` | `fromMysql(pool)` from `ossia/mysql` |
| `node:sqlite` or `better-sqlite3` | `fromSqlite(db)` from `ossia/sqlite` |

For anything else, write a function that runs a query:

```ts
import type { Database } from 'ossia'

const database: Database = {
  dialect: 'postgres',
  // `sql` uses ? for parameters. Return the rows, or an empty array.
  query: async (sql, params) => …,
}
```

## Load

ossia writes one row when someone first sees a test, and one for each goal. Showing a page needs no query.

Events have 2 seconds to be saved. If the database is slow or down, ossia logs the error and carries on. The browser tries twice more.

## Commands

`report`, `stop`, `prune` and `doctor` connect with `OSSIA_DATABASE_URL`, or `DATABASE_URL` if that isn't set. They read the environment, `.env.local` and `.env`, and use a driver your project already has. You can also pass `--database <url>`.
