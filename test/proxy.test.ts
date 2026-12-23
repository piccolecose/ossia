import { type NextFetchEvent, NextRequest, NextResponse } from 'next/server'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { unitKey } from '../src/core/assign.ts'
import { choose, decode } from '../src/server/identity.ts'
import { ossiaProxy, type ProxyOptions } from '../src/server/proxy.ts'

const ID = '3f0c5d0e-7c7b-4a57-9d8c-6d6b8f1f6f11'
const config = {
  goals: { signup: 'server' },
  tests: {
    card: { file: 'src/Card.tsx', goal: 'signup' },
    editor: { file: 'src/Editor.tsx', goal: 'signup', unit: 'account' },
  },
}

async function visit(
  headers: Record<string, string> = {},
  {
    url = 'http://localhost/',
    using = config,
    ...options
  }: ProxyOptions & { url?: string; using?: object } = {},
) {
  const request = new NextRequest(url, { headers: { accept: 'text/html', ...headers } })
  const response = await ossiaProxy(using, options)(request, {} as NextFetchEvent)
  return {
    response,
    cookie: (response as NextResponse).cookies.get('ossia'),
    identity: decode(response.headers.get('x-middleware-request-x-ossia')),
  }
}

afterEach(() => {
  vi.unstubAllEnvs()
  vi.restoreAllMocks()
})

describe('ossiaProxy', () => {
  it('gives a new visitor an ID, and keeps the page out of shared caches', async () => {
    const { cookie, identity, response } = await visit({}, { url: 'https://shop.test/' })
    expect(cookie).toMatchObject({ httpOnly: true, sameSite: 'lax', secure: true, maxAge: 90 * 86_400 })
    expect(identity?.visitor).toBe(unitKey('visitor', cookie?.value ?? ''))
    expect(response.headers.get('cache-control')).toBe('private, no-store')
  })

  it('recognises a returning visitor without touching the cookie', async () => {
    const { cookie, identity, response } = await visit({ cookie: `ossia=${ID}` })
    expect(cookie).toBeUndefined()
    expect(identity?.visitor).toBe(unitKey('visitor', ID))
    expect(response.headers.has('cache-control')).toBe(false)
  })

  it('replaces a header sent by the client', async () => {
    const { identity } = await visit({ 'x-ossia': 'visitor=forged', cookie: `ossia=${ID}` })
    expect(identity?.visitor).toBe(unitKey('visitor', ID))
  })

  it.each([
    ['people who opted out', { cookie: 'ossia=off' }, {}],
    ['crawlers', { 'user-agent': 'Mozilla/5.0 (compatible; Googlebot/2.1)' }, {}],
    ['people who refused consent', { cookie: `ossia=${ID}` }, { consent: () => false }],
    ['requests that are not page loads', { accept: 'application/json' }, {}],
  ])('does not measure %s', async (_, headers, options) => {
    const { cookie, identity } = await visit(headers, options)
    expect(cookie).toBeUndefined()
    expect(identity).toEqual({})
  })

  it('does not set a cookie unless a test needs one', async () => {
    const { cookie } = await visit({}, { using: { tests: { editor: { file: 'E.tsx', unit: 'account' } } } })
    expect(cookie).toBeUndefined()
  })

  it('stops everything when OSSIA_OFF is set', async () => {
    vi.stubEnv('OSSIA_OFF', '1')
    expect((await visit()).identity).toEqual({})
  })

  it('identifies the account, and survives a failing lookup', async () => {
    expect((await visit({}, { account: () => 'acme' })).identity?.account).toBe(unitKey('account', 'acme'))
    const log = vi.spyOn(console, 'error').mockImplementation(() => {})
    const broken = await visit({}, { account: () => Promise.reject(new Error('session store down')) })
    expect(broken.response.status).toBe(200)
    expect(broken.identity?.account).toBeUndefined()
    expect(log).toHaveBeenCalledOnce()
  })

  it('lets anyone preview a variant, without setting a cookie', async () => {
    vi.stubEnv('NODE_ENV', 'production')
    const { identity, cookie } = await visit({}, { url: 'http://localhost/?ossia=B' })
    expect(identity).toEqual({ force: 'B' })
    expect(cookie).toBeUndefined()
    expect((await visit({}, { url: 'http://localhost/?ossia=C&variant=B' })).identity?.force).toBeUndefined()
  })

  describe('with an existing proxy', () => {
    it('keeps its headers, cookies and request changes', async () => {
      const { response, cookie, identity } = await visit(
        {},
        {
          proxy: (request) => {
            const headers = new Headers(request.headers)
            headers.set('x-tenant', 'acme')
            const next = NextResponse.next({ request: { headers } })
            next.headers.set('x-frame-options', 'DENY')
            next.cookies.set('session', 'abc')
            return next
          },
        },
      )
      expect(response.headers.get('x-frame-options')).toBe('DENY')
      expect(response.headers.get('x-middleware-request-x-tenant')).toBe('acme')
      expect((response as NextResponse).cookies.get('session')?.value).toBe('abc')
      expect(cookie).toBeDefined()
      expect(identity?.visitor).toBeDefined()
    })

    it('keeps its redirects and rewrites', async () => {
      const login = new URL('http://localhost/login')
      const redirect = await visit({}, { proxy: () => NextResponse.redirect(login) })
      expect([redirect.response.status, redirect.response.headers.get('location')]).toEqual([307, login.href])
      const rewrite = await visit({}, { proxy: () => NextResponse.rewrite(login) })
      expect(rewrite.response.headers.get('x-middleware-rewrite')).toBe(login.href)
      expect(rewrite.identity?.visitor).toBeDefined()
    })

    it('can be called with only a request, as tests of the existing proxy do', async () => {
      const proxy = ossiaProxy(config, { proxy: () => new NextResponse(null, { status: 403 }) })
      const response = await proxy(new NextRequest('http://localhost/api/keys'))
      expect(response.status).toBe(403)
    })
  })
})

describe('choose', () => {
  const test = { id: 'card', version: 1, unit: 'visitor' } as const

  it('shows A and records nothing when it does not know who is asking', () => {
    for (const identity of [null, {}, { account: 'acme' }]) {
      expect(choose(test, identity)).toEqual({ variant: 'A', enrol: false })
    }
  })

  it('gives the same person the same variant every time', () => {
    const variants = Array.from({ length: 50 }, () => choose(test, { visitor: 'ada' }).variant)
    expect(new Set(variants).size).toBe(1)
  })
})
