import { randomBytes } from 'node:crypto'
import { Problem } from '../generate/problem.ts'
import type { Dialect } from '../server/database.ts'

export interface Account {
  /** Statements for an administrator to run. */
  sql: string[]
  /** The value for `OSSIA_DATABASE_URL`. */
  url: string
}

/** A database user for ossia that can only use a schema of its own. */
export function planAccount(dialect: Dialect, name: string, adminUrl?: string): Account {
  if (dialect === 'sqlite') {
    throw new Problem('SQLite has no users or schemas', 'ossia shares your database file instead.')
  }
  if (!/^[a-z][a-z0-9_]{0,31}$/.test(name)) {
    throw new Problem(
      `${name} cannot be used as a name`,
      'Use up to 32 small letters, numbers and underscores.',
    )
  }
  const password = randomBytes(24).toString('base64url')
  if (dialect === 'mysql') {
    return {
      sql: [
        `create database ${name}`,
        `create user '${name}'@'%' identified by '${password}'`,
        `grant all privileges on ${name}.* to '${name}'@'%'`,
      ],
      url: accountUrl(adminUrl ?? 'mysql://HOST:3306', name, password, name),
    }
  }
  return {
    sql: [
      `create role ${name} login password '${password}'`,
      // Hosted databases have no true superuser, and only a member may create a schema for someone else.
      `grant ${name} to current_user`,
      `create schema ${name} authorization ${name}`,
      `alter role ${name} set search_path = ${name}`,
    ],
    url: accountUrl(adminUrl ?? 'postgres://HOST:5432/DATABASE', name, password),
  }
}

/** The same server, with a different user. Only settings about encryption and passwords are kept. */
function accountUrl(from: string, user: string, password: string, database?: string): string {
  const url = new URL(from)
  url.username = user
  url.password = password
  if (database) url.pathname = `/${database}`
  for (const key of Array.from(url.searchParams.keys())) {
    if (!/^(ssl|channel_binding|allowPublicKeyRetrieval)/.test(key)) url.searchParams.delete(key)
  }
  return url.href
}
