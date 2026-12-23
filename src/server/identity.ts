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
  /** When the proxy saw the request. Next.js does not allow components to read the clock themselves. */
  at?: number
}

export function encode({ at, ...identity }: Identity): string {
  const params = new URLSearchParams({ ...identity })
  if (at) params.set('at', String(at))
  return params.toString()
}

/** Returns null if the proxy did not run for this request. */
export function decode(header: string | null): Identity | null {
  if (header === null) return null
  const params = new URLSearchParams(header)
  const force = params.get('force')
  return {
    visitor: params.get('visitor') ?? undefined,
    account: params.get('account') ?? undefined,
    force: force === 'A' || force === 'B' ? force : undefined,
    at: Number(params.get('at')) || undefined,
  }
}

export interface Choice {
  variant: Variant
  /** When they were shown it, or null if nothing should be recorded. */
  at: number | null
}

export type Assignable = Pick<Test, 'id' | 'version' | 'unit'>

export function choose(test: Assignable, identity: Identity | null): Choice {
  if (identity?.force) return { variant: identity.force, at: null }
  const key = identity?.[test.unit]
  return key ? { variant: assign(test, key), at: identity.at ?? null } : { variant: 'A', at: null }
}
