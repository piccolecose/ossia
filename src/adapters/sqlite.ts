import { type Database, isSelect, type Row, type Value } from '../server/database.ts'

interface Statement {
  all(...params: Value[]): unknown[]
  run(...params: Value[]): unknown
}

/** Use an existing database from `node:sqlite` or `better-sqlite3`. */
export function fromSqlite(db: { prepare(sql: string): Statement }): Database {
  return {
    dialect: 'sqlite',
    async query(sql, params) {
      const statement = db.prepare(sql)
      if (isSelect(sql)) return statement.all(...params) as Row[]
      statement.run(...params)
      return []
    },
  }
}
