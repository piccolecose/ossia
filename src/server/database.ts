export type Dialect = 'postgres' | 'mysql' | 'sqlite'
export type Value = string | number | null
export type Row = Record<string, unknown>

/** The only thing ossia needs from your database. */
export interface Database {
  dialect: Dialect
  /** Run one statement that uses `?` placeholders. Return the rows of a SELECT, and anything otherwise. */
  query(sql: string, params: Value[]): Promise<Row[]>
}

/** Convert `?` placeholders to the `$1` style PostgreSQL uses. */
export function numbered(sql: string): string {
  let index = 0
  return sql.replaceAll('?', () => `$${++index}`)
}

/** Some drivers have separate methods for statements that return rows. */
export const isSelect = (sql: string) => /^\s*select\b/i.test(sql)
