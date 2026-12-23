import { existsSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { fromMysql } from '../adapters/mysql.ts'
import { fromPg } from '../adapters/pg.ts'
import { fromSqlite } from '../adapters/sqlite.ts'
import { Problem } from '../generate/problem.ts'
import type { Database } from '../server/database.ts'

export interface Connection {
  database: Database
  close(): unknown
}

/** Connect with `DATABASE_URL`, using a driver the project already has. */
export async function connect(root: string, url = readUrl(root)): Promise<Connection> {
  if (!url) {
    throw new Problem('DATABASE_URL is not set', 'Set it, add it to .env, or pass `--database <url>`.')
  }
  const load = projectImporter(root)
  if (/^postgres(ql)?:/.test(url)) {
    const pg = await load('pg')
    if (pg) {
      const pool = new pg.default.Pool({ connectionString: url })
      return { database: fromPg(pool), close: () => pool.end() }
    }
    const postgres = await load('postgres')
    if (postgres) {
      const sql = postgres.default(url)
      return { database: fromPg(sql), close: () => sql.end() }
    }
    throw new Problem('No PostgreSQL driver found', 'Install `pg` or `postgres` as a development dependency.')
  }
  if (url.startsWith('mysql:')) {
    const mysql = await load('mysql2/promise')
    if (!mysql) throw new Problem('No MySQL driver found', 'Install `mysql2` as a development dependency.')
    const pool = mysql.createPool(url)
    return { database: fromMysql(pool), close: () => pool.end() }
  }
  const file = resolve(root, url.replace(/^(file|sqlite):(\/\/)?/, ''))
  if (!existsSync(file)) {
    throw new Problem(`There is no database at ${file}`, 'Use a postgres:, mysql: or file: address.')
  }
  const { DatabaseSync } = await import('node:sqlite')
  const db = new DatabaseSync(file)
  return { database: fromSqlite(db), close: () => db.close() }
}

function readUrl(root: string): string | undefined {
  for (const file of ['.env.local', '.env']) {
    if (existsSync(join(root, file))) process.loadEnvFile(join(root, file))
  }
  return process.env.DATABASE_URL
}

/** Import from the project's own `node_modules`, or return undefined if it is not installed. */
function projectImporter(root: string) {
  const { resolve: find } = createRequire(join(root, 'package.json'))
  return async (name: string) => {
    try {
      return await import(pathToFileURL(find(name)).href)
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'MODULE_NOT_FOUND') return undefined
      throw error
    }
  }
}
