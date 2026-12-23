import { inspect } from 'node:util'
import { createPool } from 'mysql2/promise'
import pg from 'pg'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fromMysql } from '../src/adapters/mysql.ts'
import { fromPg } from '../src/adapters/pg.ts'
import { planAccount } from '../src/cli/account.ts'
import type { Database } from '../src/server/database.ts'
import { ownDatabase } from '../src/server/own.ts'
import { createStore } from '../src/server/store.ts'
import { MYSQL, PG } from './databases.ts'

const NAME = 'ossia_own_test'
const card = {
  id: 'card',
  file: '',
  goal: 'signup',
  version: 1,
  unit: 'visitor',
  days: 28,
  window: 7,
} as const
const closing: (() => unknown)[] = []

const connectPg = (url: string) => {
  const pool = new pg.Pool({ connectionString: url })
  closing.push(() => pool.end())
  return fromPg(pool)
}
const connectMysql = (url: string) => {
  const pool = createPool(url)
  closing.push(() => pool.end())
  return fromMysql(pool)
}

afterEach(async () => {
  vi.unstubAllEnvs()
  for (const close of closing.splice(0)) await close()
})

describe.each([
  ['postgres', PG, connectPg, [`drop schema if exists ${NAME} cascade`, `drop role if exists ${NAME}`]],
  [
    'mysql',
    `${MYSQL}?allowPublicKeyRetrieval=true`,
    connectMysql,
    [`drop database if exists ${NAME}`, `drop user if exists ${NAME}`],
  ],
] as const)('its own user on %s', (dialect, admin, connect, clean) => {
  let database: Database
  let url: string
  const run = async (statements: readonly string[], on = database) => {
    for (const sql of statements) await on.query(sql, [])
  }

  beforeEach(async () => {
    database = connect(admin)
    await run([...clean, 'drop table if exists private_customers', 'create table private_customers (id int)'])
    const account = planAccount(dialect, NAME, admin)
    await run(account.sql)
    url = account.url
    return async () => {
      const again = connect(admin)
      await run([...clean, 'drop table private_customers'], again)
    }
  })

  it('creates its tables when several servers start together', async () => {
    vi.stubEnv('OSSIA_DATABASE_URL', url)
    const servers = Array.from({ length: 6 }, () => createStore(ownDatabase(connect)))
    await Promise.all(servers.map((store) => store.startRun(card, 1)))
    expect(await servers[0]?.readRuns()).toHaveLength(1)
    const [table] = await database.query(
      `select table_schema as place from information_schema.tables where table_name = 'ossia_tests' and table_schema = '${NAME}'`,
      [],
    )
    expect(table?.place).toBe(NAME)
  })

  it('cannot read anything else', async () => {
    const own = connect(url)
    const theirs = dialect === 'mysql' ? 'ossia.private_customers' : 'public.private_customers'
    await expect(own.query(`select * from ${theirs}`, [])).rejects.toThrow(/denied/)
  })
})

it('works for an administrator who is not a superuser, as on hosted PostgreSQL', async () => {
  const database = connectPg(PG)
  const clean = [
    `drop schema if exists ${NAME} cascade`,
    `drop role if exists ${NAME}`,
    'drop owned by hosted_admin cascade',
    'drop role hosted_admin',
  ]
  for (const sql of clean) await database.query(sql, []).catch(() => {})
  await database.query(`create role hosted_admin login createrole password 'x'`, [])
  await database.query('grant create on database ossia to hosted_admin', [])
  try {
    const admin = PG.replace('postgres@', 'hosted_admin:x@')
    const { sql, url } = planAccount('postgres', NAME, admin)
    const hosted = connectPg(admin)
    for (const statement of sql) await hosted.query(statement, [])
    vi.stubEnv('OSSIA_DATABASE_URL', url)
    expect(await createStore(ownDatabase(connectPg)).startRun(card, 1)).toMatchObject({ id: 'card' })
  } finally {
    for (const sql of clean) await database.query(sql, [])
  }
})

it('says what is missing, connects late, and recovers', async () => {
  const connect = vi.fn(connectPg)
  const own = ownDatabase(connect)
  await expect(own.query('select 1', [])).rejects.toThrow('OSSIA_DATABASE_URL is not set')
  expect(connect).not.toHaveBeenCalled()
  vi.stubEnv('OSSIA_DATABASE_URL', PG)
  expect(await own.query('select 1 as one', [])).toEqual([{ one: 1 }])
})

it('keeps the password out of the log when the address is wrong', async () => {
  for (const url of ['mysql://me:hunter2@db.test:99999/app', 'db.test hunter2']) {
    vi.stubEnv('OSSIA_DATABASE_URL', url)
    const error = await ownDatabase(connectMysql)
      .query('select 1', [])
      .catch((error: unknown) => error)
    expect(inspect(error)).toContain('OSSIA_DATABASE_URL')
    expect(inspect(error)).not.toContain('hunter2')
  }
})

describe('planAccount', () => {
  it('keeps the server and its encryption settings, and drops the rest', () => {
    const { url } = planAccount(
      'postgres',
      'ossia',
      'postgres://me:pw@db.test:6543/app?sslmode=require&schema=public',
    )
    expect(url).toMatch(/^postgres:\/\/ossia:[\w-]{32}@db\.test:6543\/app\?sslmode=require$/)
    expect(planAccount('mysql', 'ossia', 'mysql://me@db.test/app').url).toMatch(/@db\.test\/ossia$/)
  })

  it('refuses SQLite and unsafe names', () => {
    expect(() => planAccount('sqlite', 'ossia')).toThrow('no users')
    expect(() => planAccount('postgres', `x'; drop`)).toThrow('cannot be used')
  })
})
