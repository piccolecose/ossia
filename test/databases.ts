import { DatabaseSync } from 'node:sqlite'
import { PrismaPg } from '@prisma/adapter-pg'
import BetterSqlite from 'better-sqlite3'
import { drizzle as drizzleSqlite } from 'drizzle-orm/better-sqlite3'
import { drizzle as drizzleMysql } from 'drizzle-orm/mysql2'
import { drizzle as drizzlePg } from 'drizzle-orm/node-postgres'
import { drizzle as drizzlePostgresJs } from 'drizzle-orm/postgres-js'
import { createPool } from 'mysql2/promise'
import pg from 'pg'
import postgres from 'postgres'
import { PrismaClient } from '../node_modules/.ossia-prisma/client.ts'
import { fromDrizzle } from '../src/adapters/drizzle.ts'
import { fromMysql } from '../src/adapters/mysql.ts'
import { fromPg } from '../src/adapters/pg.ts'
import { fromPrisma } from '../src/adapters/prisma.ts'
import { fromSqlite } from '../src/adapters/sqlite.ts'
import type { Database } from '../src/server/database.ts'

export interface Opened {
  database: Database
  close(): unknown
}

export const PG = 'postgres://postgres@127.0.0.1:5544/ossia'
export const MYSQL = 'mysql://root@127.0.0.1:3344/ossia'

/** Every supported way to connect. PostgreSQL and MySQL come from `docker compose up`. */
export const databases: Record<string, () => Opened> = {
  'node:sqlite': () => {
    const db = new DatabaseSync(':memory:')
    return { database: fromSqlite(db), close: () => db.close() }
  },
  'better-sqlite3': () => {
    const db = new BetterSqlite(':memory:')
    return { database: fromSqlite(db), close: () => db.close() }
  },
  pg: () => {
    const pool = new pg.Pool({ connectionString: PG })
    return { database: fromPg(pool), close: () => pool.end() }
  },
  'postgres.js': () => {
    const sql = postgres(PG)
    return { database: fromPg(sql), close: () => sql.end() }
  },
  mysql2: () => {
    const pool = createPool(MYSQL)
    return { database: fromMysql(pool), close: () => pool.end() }
  },
  'Drizzle with SQLite': () => {
    const db = new BetterSqlite(':memory:')
    return { database: fromDrizzle(drizzleSqlite(db)), close: () => db.close() }
  },
  'Drizzle with pg': () => {
    const pool = new pg.Pool({ connectionString: PG })
    return { database: fromDrizzle(drizzlePg(pool)), close: () => pool.end() }
  },
  'Drizzle with postgres.js': () => {
    const sql = postgres(PG)
    return { database: fromDrizzle(drizzlePostgresJs(sql)), close: () => sql.end() }
  },
  'Drizzle with MySQL': () => {
    const pool = createPool(MYSQL)
    return { database: fromDrizzle(drizzleMysql(pool)), close: () => pool.end() }
  },
  'Prisma with PostgreSQL': () => {
    const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: PG }) })
    return { database: fromPrisma(prisma, 'postgres'), close: () => prisma.$disconnect() }
  },
}
