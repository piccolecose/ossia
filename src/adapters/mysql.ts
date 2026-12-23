import type { Database, Row, Value } from '../server/database.ts'

interface MysqlPool {
  query(sql: string, params: Value[]): Promise<[unknown, unknown]>
}

/** Use an existing pool or connection from `mysql2/promise`. */
export function fromMysql(pool: MysqlPool): Database {
  return {
    dialect: 'mysql',
    async query(sql, params) {
      const [rows] = await pool.query(sql, params)
      return rows as Row[]
    },
  }
}
