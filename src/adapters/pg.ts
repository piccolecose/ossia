import { type Database, numbered, type Row, type Value } from '../server/database.ts'

/** A `pg` Pool or Client. */
interface PgClient {
  query(sql: string, params: Value[]): Promise<{ rows: Row[] }>
}

/** A `postgres` (Postgres.js) instance. */
interface PostgresJs {
  unsafe(sql: string, params: Value[]): PromiseLike<Row[]>
}

/** Use an existing `pg` pool or Postgres.js instance. */
export function fromPg(client: PgClient | PostgresJs): Database {
  return {
    dialect: 'postgres',
    async query(sql, params) {
      if ('unsafe' in client) return client.unsafe(numbered(sql), params)
      return (await client.query(numbered(sql), params)).rows
    },
  }
}
