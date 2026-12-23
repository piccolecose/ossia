# Databases

ossia works with PostgreSQL, MySQL 8 and SQLite, and adds three tables: `ossia_tests`, `ossia_enrolments` and `ossia_events`.

`init` picks an adapter and writes the tables in the right format. To see them, run `npx ossia schema`.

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

`report`, `stop`, `prune` and `doctor` connect with `DATABASE_URL`, from the environment, `.env.local` or `.env`. You can also pass `--database <url>`. They use the driver your project already has.
