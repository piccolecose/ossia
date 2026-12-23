import { createHash } from 'node:crypto'
import type { Test, Unit, Variant } from './config.ts'

const sha256 = (text: string) => createHash('sha256').update(text).digest()

/** The stored form of a visitor or account ID, so the database never holds the original. */
export function unitKey(unit: Unit, id: string): string {
  return sha256(`${unit}:${id}`).toString('hex').slice(0, 32)
}

/** The same person always gets the same variant for a given test and version. */
export function assign(test: Pick<Test, 'id' | 'version'>, key: string): Variant {
  const hash = sha256(JSON.stringify([test.id, test.version, key]))
  return hash.readUInt32BE(0) < 2 ** 31 ? 'A' : 'B'
}
