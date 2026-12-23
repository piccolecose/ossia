import type { Database, Dialect } from './database.ts'

export interface Column {
  name: string
  type: 'text' | 'int' | 'time' | 'long'
  length?: number
  optional?: boolean
}

interface Table {
  name: string
  columns: Column[]
  key: string[]
  indexes: { name: string; columns: string[] }[]
}

const text = (name: string, length: number): Column => ({ name, type: 'text', length })
const int = (name: string): Column => ({ name, type: 'int' })
/** Milliseconds since 1970, in UTC. */
const time = (name: string): Column => ({ name, type: 'time' })
const optional = (column: Column): Column => ({ ...column, optional: true })

/**
 * The single definition of ossia's tables. SQL, Drizzle and Prisma are all written from it.
 * `ossia_tests` is last, so if it exists then the rest do too.
 */
export const TABLES: Table[] = [
  {
    name: 'ossia_enrolments',
    columns: [
      text('test_id', 64),
      int('version'),
      text('unit_key', 32),
      text('variant', 1),
      int('day'),
      time('enrolled_at'),
    ],
    key: ['test_id', 'version', 'unit_key'],
    indexes: [{ name: 'ossia_enrolments_unit', columns: ['unit_key'] }],
  },
  {
    name: 'ossia_events',
    columns: [
      text('id', 64),
      optional(text('visitor_key', 32)),
      optional(text('account_key', 32)),
      text('goal', 80),
      time('occurred_at'),
    ],
    key: ['id'],
    indexes: [
      { name: 'ossia_events_visitor', columns: ['visitor_key', 'occurred_at', 'goal'] },
      { name: 'ossia_events_account', columns: ['account_key', 'occurred_at', 'goal'] },
      { name: 'ossia_events_time', columns: ['occurred_at'] },
    ],
  },
  {
    name: 'ossia_tests',
    columns: [
      text('id', 64),
      int('version'),
      text('goal', 64),
      text('unit', 16),
      int('days'),
      int('window_days'),
      time('started_at'),
      optional(time('stopped_at')),
      optional({ name: 'results', type: 'long' }),
    ],
    key: ['id', 'version'],
    indexes: [],
  },
]

export const tableNames = TABLES.map((table) => table.name)

/** Statements that create the tables. */
export function sqlSchema(dialect: Dialect): string[] {
  const types =
    dialect === 'sqlite'
      ? { text: 'text', int: 'integer', time: 'integer', long: 'text' }
      : { text: 'varchar', int: 'int', time: 'bigint', long: dialect === 'mysql' ? 'longtext' : 'text' }
  const list = (names: string[]) => `(${names.join(', ')})`
  return TABLES.flatMap(({ name, columns, key, indexes }) => {
    const lines = columns.map((column) => {
      const size = column.length && dialect !== 'sqlite' ? `(${column.length})` : ''
      return `${column.name} ${types[column.type]}${size}${column.optional ? '' : ' not null'}`
    })
    lines.push(`primary key ${list(key)}`)
    // MySQL cannot say "if not exists" for an index, so its indexes are part of the table.
    const inline = dialect === 'mysql'
    if (inline) lines.push(...indexes.map((index) => `index ${index.name} ${list(index.columns)}`))
    return [
      `create table if not exists ${name} (\n  ${lines.join(',\n  ')}\n)`,
      ...(inline ? [] : indexes).map(
        (index) => `create index if not exists ${index.name} on ${name} ${list(index.columns)}`,
      ),
    ]
  })
}

/** Create any tables that are missing. */
export async function createTables(db: Database) {
  const exist = await db.query('select id from ossia_tests where 1 = 0', []).then(
    () => true,
    () => false,
  )
  if (exist) return
  for (const sql of sqlSchema(db.dialect)) {
    // When servers start together, PostgreSQL can refuse all but one, despite "if not exists". By then it exists.
    await db.query(sql, []).catch(() => db.query(sql, []))
  }
}
