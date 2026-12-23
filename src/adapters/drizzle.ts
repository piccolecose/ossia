import { entityKind, type SQL, sql } from 'drizzle-orm'
import { type Database, type Dialect, isSelect, type Row } from '../server/database.ts'

interface DrizzleDatabase {
  execute?(query: SQL): PromiseLike<unknown>
  all?(query: SQL): unknown
  run?(query: SQL): unknown
}

/** Use an existing Drizzle instance for PostgreSQL, MySQL or SQLite. */
export function fromDrizzle(db: DrizzleDatabase): Database {
  const dialect = readDialect(db)
  return {
    dialect,
    async query(text, params) {
      const [first = '', ...rest] = text.split('?')
      const query = sql.raw(first)
      for (const [index, part] of rest.entries()) query.append(sql`${params[index]}`).append(sql.raw(part))
      if (dialect !== 'sqlite') return toRows(await db.execute?.(query))
      return toRows(await (isSelect(text) ? db.all?.(query) : db.run?.(query)))
    },
  }
}

/** Drivers return rows on their own, under `rows`, or paired with column details. */
function toRows(result: unknown): Row[] {
  if (!Array.isArray(result)) return (result as { rows?: Row[] } | undefined)?.rows ?? []
  const [first] = result as [Row[]] | Row[]
  return Array.isArray(first) ? first : (result as Row[])
}

function readDialect(db: object): Dialect {
  const { dialect } = db as { dialect?: { constructor: { [entityKind]?: string } } }
  const kind = dialect?.constructor[entityKind] ?? ''
  if (kind.startsWith('Pg')) return 'postgres'
  if (kind.startsWith('MySql')) return 'mysql'
  if (kind.startsWith('SQLite')) return 'sqlite'
  throw new Error('fromDrizzle needs a Drizzle instance for PostgreSQL, MySQL or SQLite')
}
