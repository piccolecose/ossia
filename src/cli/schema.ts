import type { Dialect } from '../server/database.ts'
import { type Column, sqlSchema, TABLES } from '../server/tables.ts'

const camel = (name: string) => name.replaceAll(/_(\w)/g, (_, letter: string) => letter.toUpperCase())
const pascal = (name: string) => name.replaceAll(/(?:^|_)(\w)/g, (_, letter: string) => letter.toUpperCase())
const quoted = (names: string[]) => names.map((name) => `t.${camel(name)}`).join(', ')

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
  const names = [...new Set(['index', table, 'primaryKey', ...Object.values(types)])].toSorted()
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
