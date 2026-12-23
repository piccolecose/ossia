import type { Database, Dialect } from './database.ts'
import { createTables } from './tables.ts'

/**
 * Give ossia its own connection, from `OSSIA_DATABASE_URL`. It connects when first needed, and creates
 * its tables. `npx ossia database` makes a user and schema for it.
 */
export function ownDatabase(connect: (url: string) => Database): Database {
  let database: Database | undefined
  let ready: Promise<void> | undefined

  const open = async () => {
    const url = process.env.OSSIA_DATABASE_URL
    if (!url) throw new Error('OSSIA_DATABASE_URL is not set. `npx ossia database` explains how to get one.')
    try {
      database ??= connect(url)
    } catch (error) {
      // The original error can hold the whole address, password included, and this one will be logged.
      // oxlint-disable-next-line preserve-caught-error
      throw new Error(`OSSIA_DATABASE_URL could not be used: ${(error as Error).message}`)
    }
    ready ??= createTables(database).catch((error) => {
      ready = undefined
      throw error
    })
    await ready
    return database
  }

  return {
    get dialect() {
      return dialectOf(process.env.OSSIA_DATABASE_URL ?? '')
    },
    query: async (sql, params) => (await open()).query(sql, params),
  }
}

export function dialectOf(url: string): Dialect {
  if (/^postgres(ql)?:/.test(url)) return 'postgres'
  return url.startsWith('mysql:') ? 'mysql' : 'sqlite'
}
