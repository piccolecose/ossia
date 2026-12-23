import { existsSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import type * as Mysql from 'mysql2/promise'
import type Pg from 'pg'
import type Postgres from 'postgres'
import { fromMysql } from '../adapters/mysql.ts'
import { fromPg } from '../adapters/pg.ts'
import { fromSqlite } from '../adapters/sqlite.ts'
import { Problem } from '../generate/problem.ts'
import type { Database } from '../server/database.ts'
import { createTables } from '../server/tables.ts'

export interface Connection {
  database: Database
  close(): unknown
}

/** Connect to ossia's tables. Without an address, use the one from the environment. */
export async function connect(root: string, given?: string): Promise<Connection> {
  loadEnv(root)
  const own = process.env.OSSIA_DATABASE_URL
  const url = given ?? own ?? process.env.DATABASE_URL
  if (!url) {
    throw new Problem(
      'OSSIA_DATABASE_URL is not set',
      'Set it, add it to .env.local, or pass `--database <url>`. `npx ossia database` explains how to get one.',
    )
  }
  const connection = await open(root, url)
  if (url !== own) return connection
  try {
    await createTables(connection.database)
    return connection
  } catch (error) {
    await connection.close()
    throw error
  }
}

/** Open a database with a driver the project already has. */
export async function open(root: string, url: string): Promise<Connection> {
  const load = projectImporter(root)
  if (/^postgres(ql)?:/.test(url)) {
    const pg = await load<{ default: typeof Pg }>('pg')
    if (pg) {
      const pool = new pg.default.Pool({ connectionString: url })
      return { database: fromPg(pool), close: () => pool.end() }
    }
    const postgres = await load<{ default: typeof Postgres }>('postgres')
    if (postgres) {
      const sql = postgres.default(url)
      return { database: fromPg(sql), close: () => sql.end() }
    }
    throw new Problem('No PostgreSQL driver found', 'Install `pg` or `postgres` as a development dependency.')
  }
  if (url.startsWith('mysql:')) {
    const mysql = await load<typeof Mysql>('mysql2/promise')
    if (!mysql) throw new Problem('No MySQL driver found', 'Install `mysql2` as a development dependency.')
    const pool = mysql.createPool(url)
    return { database: fromMysql(pool), close: () => pool.end() }
  }
  const file = resolve(root, url.replace(/^(file|sqlite):(\/\/)?/, ''))
  if (!existsSync(file)) {
    // The address may be a mistyped one with a password in it, so do not repeat it.
    throw new Problem(
      'The database address is not one ossia can use',
      'It starts with postgres:, mysql: or file:, and a file has to exist.',
    )
  }
  const { DatabaseSync } = await import('node:sqlite')
  const db = new DatabaseSync(file)
  return { database: fromSqlite(db), close: () => db.close() }
}

/** Read the files that Next.js reads. Variables that are already set win. */
export function loadEnv(root: string) {
  for (const file of ['.env.local', '.env']) {
    if (existsSync(join(root, file))) process.loadEnvFile(join(root, file))
  }
}

/** Import from the project's own `node_modules`, or return undefined if it is not installed. */
function projectImporter(root: string) {
  const { resolve: find } = createRequire(join(root, 'package.json'))
  return async <T>(name: string): Promise<T | undefined> => {
    try {
      return (await import(pathToFileURL(find(name)).href)) as T
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'MODULE_NOT_FOUND') return undefined
      throw error
    }
  }
}
