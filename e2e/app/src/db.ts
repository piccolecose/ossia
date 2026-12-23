import { DatabaseSync } from 'node:sqlite'

export const db = new DatabaseSync('data.db', { timeout: 5_000 })
