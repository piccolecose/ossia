import type { Dialect } from '../server/database.ts'

interface Column {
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

/** The single definition of ossia's tables. SQL, Drizzle and Prisma are all written from it. */
const TABLES: Table[] = [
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
]

export const tableNames = TABLES.map((table) => table.name)

const camel = (name: string) => name.replace(/_(\w)/g, (_, letter: string) => letter.toUpperCase())
const pascal = (name: string) => name.replace(/(?:^|_)(\w)/g, (_, letter: string) => letter.toUpperCase())
const quoted = (names: string[]) => names.map((name) => `t.${camel(name)}`).join(', ')

/** Statements that create the tables. */
export function sqlSchema(dialect: Dialect): string[] {
  const types =
    dialect === 'sqlite'
      ? { text: 'text', int: 'integer', time: 'integer', long: 'text' }
      : { text: 'varchar', int: 'int', time: 'bigint', long: dialect === 'mysql' ? 'longtext' : 'text' }
  return TABLES.flatMap(({ name, columns, key, indexes }) => [
    `create table ${name} (\n${[
      ...columns.map((column) => {
        const size = column.length && dialect !== 'sqlite' ? `(${column.length})` : ''
        return `  ${column.name} ${types[column.type]}${size}${column.optional ? '' : ' not null'}`
      }),
      `  primary key (${key.join(', ')})`,
    ].join(',\n')}\n)`,
    ...indexes.map((index) => `create index ${index.name} on ${name} (${index.columns.join(', ')})`),
  ])
}

export const sqlFile = (dialect: Dialect) => `${sqlSchema(dialect).join(';\n\n')};\n`

export function drizzleSchema(dialect: Dialect): string {
  const { module, table, types } = {
    postgres: {
      module: 'pg-core',
      table: 'pgTable',
      types: { text: 'varchar', int: 'integer', time: 'bigint', long: 'text' },
    },
    mysql: {
      module: 'mysql-core',
      table: 'mysqlTable',
      types: { text: 'varchar', int: 'int', time: 'bigint', long: 'longtext' },
    },
    sqlite: {
      module: 'sqlite-core',
      table: 'sqliteTable',
      types: { text: 'text', int: 'integer', time: 'integer', long: 'text' },
    },
  }[dialect]

  const column = ({ name, type, length, optional: maybe }: Column) => {
    const settings = {
      text: dialect === 'sqlite' ? '' : `, { length: ${length} }`,
      time: dialect === 'sqlite' ? '' : `, { mode: 'number' }`,
      int: '',
      long: '',
    }[type]
    return `    ${camel(name)}: ${types[type]}('${name}'${settings})${maybe ? '' : '.notNull()'},`
  }
  const names = [...new Set(['index', table, 'primaryKey', ...Object.values(types)])].sort()
  const tables = TABLES.map(
    ({ name, columns, key, indexes }) => `export const ${camel(name)} = ${table}(
  '${name}',
  {
${columns.map(column).join('\n')}
  },
  (t) => [
${[
  `    primaryKey({ columns: [${quoted(key)}] }),`,
  ...indexes.map((index) => `    index('${index.name}').on(${quoted(index.columns)}),`),
].join('\n')}
  ],
)
`,
  )
  return `// Tables for ossia. Times are milliseconds since 1970, in UTC.
import { ${names.join(', ')} } from 'drizzle-orm/${module}'

${tables.join('\n')}`
}

export function prismaSchema(dialect: Dialect): string {
  const column = ({ name, type, length, optional: maybe }: Column) => {
    const base = { text: 'String', int: 'Int', time: 'BigInt', long: 'String' }[type]
    const size = type === 'text' && dialect !== 'sqlite' ? ` @db.VarChar(${length})` : ''
    const long = type === 'long' && dialect === 'mysql' ? ' @db.LongText' : ''
    return `  ${camel(name)} ${base}${maybe ? '?' : ''} @map("${name}")${size}${long}`
  }
  const fields = (names: string[]) => names.map(camel).join(', ')
  return `// Tables for ossia. Times are milliseconds since 1970, in UTC.
${TABLES.map(
  ({ name, columns, key, indexes }) => `model ${pascal(name)} {
${columns.map(column).join('\n')}

  @@id([${fields(key)}])
${indexes.map((index) => `  @@index([${fields(index.columns)}], map: "${index.name}")\n`).join('')}  @@map("${name}")
}
`,
).join('\n')}`
}
