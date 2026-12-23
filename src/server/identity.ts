import { assign } from '../core/assign.ts'
import type { Test, Variant } from '../core/config.ts'

/** Set by the proxy on every request it handles, replacing anything the client sent. */
export const HEADER = 'x-ossia'

/** Who is asking, as hashed keys. Empty when the person should not be measured. */
export interface Identity {
  visitor?: string
  account?: string
  /** Variant chosen by hand during development. */
  force?: Variant
}

export const encode = (identity: Identity) => new URLSearchParams({ ...identity }).toString()

/** Returns null if the proxy did not run for this request. */
export function decode(header: string | null): Identity | null {
  if (header === null) return null
  const params = new URLSearchParams(header)
  const force = params.get('force')
  return {
    visitor: params.get('visitor') ?? undefined,
    account: params.get('account') ?? undefined,
    force: force === 'A' || force === 'B' ? force : undefined,
  }
}

export interface Choice {
  variant: Variant
  /** False when nothing should be recorded. */
  enrol: boolean
}

export type Assignable = Pick<Test, 'id' | 'version' | 'unit'>

export function choose(test: Assignable, identity: Identity | null): Choice {
  if (identity?.force) return { variant: identity.force, enrol: false }
  const key = identity?.[test.unit]
  return key ? { variant: assign(test, key), enrol: true } : { variant: 'A', enrol: false }
}
