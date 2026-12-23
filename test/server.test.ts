import { DatabaseSync } from 'node:sqlite'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fromSqlite } from '../src/adapters/sqlite.ts'
import { assign, unitKey } from '../src/core/assign.ts'
import { DAY } from '../src/core/report.ts'
import { createOssia } from '../src/server/index.tsx'
import { sqlSchema } from '../src/server/tables.ts'

const requestHeaders = vi.hoisted(() => ({ current: new Headers() }))
const jar = vi.hoisted(() => ({ set: vi.fn(), delete: vi.fn() }))
vi.mock('next/headers', () => ({ headers: async () => requestHeaders.current, cookies: async () => jar }))

const NOW = Date.UTC(2026, 11, 23, 12)
const visitor = unitKey('visitor', 'ada')
const account = unitKey('account', 'acme')
const config = {
  goals: { signup: 'server', 'demo.opened': 'browser' },
  tests: {
    card: { file: 'src/Card.tsx', goal: 'signup' },
    editor: { file: 'src/Editor.tsx', goal: 'signup', unit: 'account' },
  },
} as const

let db: DatabaseSync
const onError = vi.fn()
const start = (options = {}) => createOssia({ config, database: fromSqlite(db), onError, ...options })
const rows = (table: string) => db.prepare(`select * from ossia_${table}`).all()

function post(body: unknown, headers: Record<string, string> = {}) {
  return new Request('http://localhost/api/ossia', {
    method: 'POST',
    headers: {
      'sec-fetch-site': 'same-origin',
      'content-type': 'application/json',
      'x-ossia': `visitor=${visitor}`,
      ...headers,
    },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  })
}

beforeEach(() => {
  vi.useFakeTimers({ now: NOW })
  onError.mockReset()
  requestHeaders.current = new Headers({ 'x-ossia': `visitor=${visitor}` })
  db = new DatabaseSync(':memory:')
  for (const sql of sqlSchema('sqlite')) db.exec(sql)
})
afterEach(() => vi.useRealTimers())

describe('handler', () => {
  const seen = { id: 'card', version: 1 }

  it('enrols someone once, in the variant they were shown', async () => {
    const { handler } = start()
    expect((await handler(post(seen))).status).toBe(202)
    expect((await handler(post(seen))).status).toBe(202)
    expect(rows('enrolments')).toMatchObject([
      { unit_key: visitor, variant: assign({ id: 'card', version: 1 }, visitor) },
    ])
  })

  it('allows for a slow connection, but not for a time the browser made up', async () => {
    await start().handler(post({ ...seen, waited: 6_000 }))
    await start().handler(post({ ...seen, waited: 1e12 }, { 'x-ossia': 'visitor=grace' }))
    await start().handler(post({ ...seen, waited: -5 }, { 'x-ossia': 'visitor=joan' }))
    expect(rows('enrolments').map((row) => Number(row.enrolled_at) - NOW)).toEqual([-6_000, -60_000, 0])
  })

  it('credits leaving a page to a known test only', async () => {
    const { handler } = start()
    await handler(post(seen))
    expect((await handler(post({ goal: 'engaged', id: 'card' }))).status).toBe(202)
    expect((await handler(post({ goal: 'engaged', id: 'nope' }))).status).toBe(403)
    expect((await handler(post({ goal: 'engaged' }))).status).toBe(403)
    expect(rows('events')).toMatchObject([{ goal: 'engaged:card' }])
  })

  it.each([
    ['another site', post(seen, { 'sec-fetch-site': 'cross-site' }), 403],
    ['a server goal', post({ goal: 'signup' }), 403],
    ['an unknown goal', post({ goal: 'nope' }), 403],
    ['an unknown test', post({ ...seen, id: 'nope' }), 404],
    ['an older version', post({ ...seen, version: 2 }), 404],
    ['nonsense', post('{'), 400],
    ['a huge body', post('x'.repeat(5_000)), 413],
  ])('refuses %s', async (_, request, status) => {
    expect((await start().handler(request)).status).toBe(status)
    expect([...rows('enrolments'), ...rows('events')]).toEqual([])
  })

  it('checks the origin when the browser does not say where a request came from', async () => {
    const from = (origin: string) => {
      const request = post(seen, { origin, host: 'shop.test' })
      request.headers.delete('sec-fetch-site')
      return start().handler(request)
    }
    expect((await from('https://shop.test')).status).toBe(202)
    expect((await from('https://evil.test')).status).toBe(403)
  })

  it('accepts but does not store events from someone who is not measured', async () => {
    const { handler } = start()
    expect((await handler(post(seen, { 'x-ossia': '' }))).status).toBe(202)
    expect((await handler(post({ goal: 'demo.opened' }, { 'x-ossia': '' }))).status).toBe(202)
    expect([...rows('enrolments'), ...rows('events')]).toEqual([])
  })

  it('explains when proxy.ts did not run', async () => {
    const request = post(seen)
    request.headers.delete('x-ossia')
    expect((await start().handler(request)).status).toBe(500)
    expect(String(onError.mock.lastCall)).toContain('matcher')
  })

  it('answers 503 when the database is down, so the browser tries again', async () => {
    db.close()
    expect((await start().handler(post(seen))).status).toBe(503)
    expect(onError).toHaveBeenCalledOnce()
  })

  it('stops a test only for someone allowed to', async () => {
    const stop = () =>
      post('stop=card', { 'content-type': 'application/x-www-form-urlencoded', referer: '/admin' })
    await start().handler(post(seen))
    expect((await start().handler(stop())).status).toBe(403)
    const allowed = await start({ authorize: () => true }).handler(stop())
    expect([allowed.status, allowed.headers.get('location')]).toEqual([303, '/admin'])
    expect(rows('tests')).toMatchObject([{ stopped_at: NOW }])
  })
})

describe('track', () => {
  beforeEach(async () => {
    const { handler } = start()
    await handler(post({ id: 'card', version: 1 }))
    await handler(post({ id: 'editor', version: 1 }, { 'x-ossia': `account=${account}` }))
  })

  it('records a goal for the current visitor', async () => {
    expect(await start().track('signup')).toEqual({ ok: true })
    expect(rows('events')).toMatchObject([{ visitor_key: visitor, account_key: null, goal: 'signup' }])
  })

  it('counts a repeated ID once, per goal', async () => {
    const { track } = start()
    for (const goal of ['signup', 'signup', 'demo.opened'] as const) await track(goal, { id: 'order-1' })
    expect(rows('events')).toHaveLength(2)
  })

  it('works outside a visitor request, with an account or a saved visitor', async () => {
    requestHeaders.current = new Headers()
    const { track } = start()
    expect(await track('signup')).toEqual({ ok: false, reason: 'not measured' })
    expect(await track('signup', { account: 'in no test' })).toEqual({ ok: false, reason: 'not measured' })
    await track('signup', { account: 'acme' })
    await track('signup', { visitor })
    expect(rows('events')).toMatchObject([{ account_key: account }, { visitor_key: visitor }])
  })

  it('reports an undeclared goal instead of throwing', async () => {
    // @ts-expect-error Goals are typed from ossia.json.
    expect(await start().track('typo')).toEqual({ ok: false, reason: 'unknown goal' })
    expect(String(onError.mock.lastCall)).toContain('"typo" is not declared')
  })

  it('never throws or hangs because of the database', async () => {
    const hang = start({ database: { dialect: 'sqlite', query: () => new Promise(() => {}) } }).track(
      'signup',
    )
    await vi.advanceTimersByTimeAsync(2_000)
    expect(await hang).toEqual({ ok: false, reason: 'failed' })
    db.close()
    expect(await start().track('signup')).toEqual({ ok: false, reason: 'failed' })
  })
})

describe('results', () => {
  it('reports a whole test from first visit to finish', async () => {
    const ossia = start()
    for (let i = 0; i < 40; i++) {
      requestHeaders.current = new Headers({ 'x-ossia': `visitor=${unitKey('visitor', `${i}`)}` })
      await ossia.handler(post({ id: 'card', version: 1 }, Object.fromEntries(requestHeaders.current)))
      if (i % 2) await ossia.track('signup')
    }
    const [running] = await ossia.reports()
    expect(running).toMatchObject({ id: 'card', status: 'running', suggestion: null })
    const [primary] = running?.goals ?? []
    expect((primary?.a.people ?? 0) + (primary?.b.people ?? 0)).toBe(40)
    expect((primary?.a.conversions ?? 0) + (primary?.b.conversions ?? 0)).toBe(20)

    vi.setSystemTime(NOW + 36 * DAY)
    expect(await ossia.prune()).toEqual({ finished: ['card'] })
    expect([...rows('enrolments'), ...rows('events')]).toEqual([])
    const [finished] = await ossia.reports()
    expect(finished).toMatchObject({ status: 'finished', goals: running?.goals })
  })

  it('takes nobody new once a test has closed', async () => {
    const { handler } = start()
    await handler(post({ id: 'card', version: 1 }))
    vi.setSystemTime(NOW + 29 * DAY)
    const late = { 'x-ossia': 'visitor=late' }
    expect((await handler(post({ id: 'card', version: 1 }, late))).status).toBe(202)
    expect(rows('enrolments')).toHaveLength(1)
  })
})

describe('privacy', () => {
  it('opts someone out and deletes what was held', async () => {
    const ossia = start()
    await ossia.handler(post({ id: 'card', version: 1 }))
    await ossia.track('signup')
    await ossia.optOut()
    expect(jar.set).toHaveBeenCalledWith('ossia', 'off', expect.objectContaining({ maxAge: 365 * 86_400 }))
    expect([...rows('enrolments'), ...rows('events')]).toEqual([])
  })

  it('forgets an account', async () => {
    const ossia = start()
    await ossia.handler(post({ id: 'editor', version: 1 }, { 'x-ossia': `account=${account}` }))
    await ossia.track('signup', { account: 'acme' })
    expect(rows('events')).toHaveLength(1)
    await ossia.forget({ account: 'acme' })
    expect(rows('events')).toEqual([])
  })
})

describe('authorize', () => {
  afterEach(() => vi.unstubAllEnvs())

  it.each([
    ['production', undefined, false],
    ['development', undefined, true],
    ['production', () => true, true],
    ['development', () => false, false],
  ])('in %s with %s: %s', async (mode, authorize, expected) => {
    vi.stubEnv('NODE_ENV', mode)
    expect(await start(authorize && { authorize }).authorize()).toBe(expected)
  })
})

describe('results over HTTPS', () => {
  const TOKEN = 'a-long-enough-secret'
  const read = (path = '', token?: string) =>
    start().handler(
      new Request(`https://example.com/api/ossia${path}`, {
        headers: token ? { authorization: `Bearer ${token}` } : {},
      }),
    )
  afterEach(() => vi.unstubAllEnvs())

  it('needs the token, and works for nobody until there is one', async () => {
    for (const token of [undefined, '', 'undefined', TOKEN]) {
      expect((await read('', token)).status).toBe(401)
    }
    vi.stubEnv('OSSIA_TOKEN', TOKEN)
    for (const token of [undefined, '', TOKEN.toUpperCase(), `${TOKEN}2`]) {
      expect((await read('', token)).status).toBe(401)
    }
    expect((await read('', TOKEN)).status).toBe(200)
  })

  it('refuses a token that could be guessed', async () => {
    vi.stubEnv('OSSIA_TOKEN', 'test')
    expect((await read('', 'test')).status).toBe(401)
    expect(String(onError.mock.lastCall)).toContain('at least 16 characters')
  })

  it('sends one test or all of them, and is not cached', async () => {
    vi.stubEnv('OSSIA_TOKEN', TOKEN)
    await start().handler(post({ id: 'card', version: 1 }))
    const all = await read('', TOKEN)
    expect(all.headers.get('cache-control')).toBe('no-store')
    expect(await all.json()).toMatchObject([{ id: 'card', version: 1 }])
    expect(await (await read('?test=card&version=2', TOKEN)).json()).toEqual([])
  })

  it('says when the database cannot be read', async () => {
    vi.stubEnv('OSSIA_TOKEN', TOKEN)
    db.close()
    expect((await read('', TOKEN)).status).toBe(503)
    expect(onError).toHaveBeenCalled()
  })
})
