import { type NextFetchEvent, type NextProxy, type NextRequest, NextResponse } from 'next/server'
import { unitKey } from '../core/assign.ts'
import { type Config, parseConfig } from '../core/config.ts'
import { COOKIE, OPTED_OUT, VISITOR_SECONDS } from './cookie.ts'
import { encode, HEADER, type Identity } from './identity.ts'

type Lookup<T> = (request: NextRequest) => T | Promise<T>

export interface ProxyOptions {
  /** ID of the signed-in account, for tests with `"unit": "account"`. Runs on every request, so keep it quick. */
  account?: Lookup<string | null | undefined>
  /** Return false to show variant A and record nothing. */
  consent?: Lookup<boolean>
  /** Your existing proxy, if you have one. */
  proxy?: NextProxy
}

/** Give each visitor a stable ID, and pass it to the page being rendered. */
export function ossiaProxy(config: Config, options: ProxyOptions = {}) {
  const { tests } = parseConfig(config)
  const has = (unit: string) => tests.some((test) => test.unit === unit)
  const units = { visitor: has('visitor'), account: has('account') }

  return async (request: NextRequest, event?: NextFetchEvent): Promise<Response> => {
    const { identity, newVisitor } = await identify(request, units, options)
    const response = (await options.proxy?.(request, event as NextFetchEvent)) ?? NextResponse.next()
    const result = new NextResponse(response.body, response)
    forward(request, result, encode(identity))
    if (newVisitor) {
      result.cookies.set(COOKIE, newVisitor, {
        httpOnly: true,
        maxAge: VISITOR_SECONDS,
        path: '/',
        sameSite: 'lax',
        secure: request.nextUrl.protocol === 'https:',
      })
      // A shared cache must never hand one visitor's ID to another.
      result.headers.set('cache-control', 'private, no-store')
    }
    return result
  }
}

async function identify(
  request: NextRequest,
  units: { visitor: boolean; account: boolean },
  options: ProxyOptions,
): Promise<{ identity: Identity; newVisitor?: string }> {
  // Safe on a live site: half of all visitors see each variant anyway, and nothing is recorded.
  const force = request.nextUrl.searchParams.get('ossia')
  if (force === 'A' || force === 'B') return { identity: { force } }
  const cookie = request.cookies.get(COOKIE)?.value
  if (process.env.OSSIA_OFF || cookie === OPTED_OUT || isCrawler(request)) return { identity: {} }
  if (options.consent && !(await attempt(options.consent, request))) return { identity: {} }

  const identity: Identity = {}
  const account = units.account && (await attempt(options.account, request))
  if (account) identity.account = unitKey('account', account)
  if (!units.visitor) return { identity }

  const known = cookie && /^[\w-]{36}$/.test(cookie) ? cookie : undefined
  const newVisitor = known || !isPageLoad(request) ? undefined : crypto.randomUUID()
  const visitor = known ?? newVisitor
  if (visitor) identity.visitor = unitKey('visitor', visitor)
  return { identity, newVisitor }
}

/** A failing lookup costs a measurement, never the page. */
async function attempt<T>(lookup: Lookup<T> | undefined, request: NextRequest): Promise<T | undefined> {
  try {
    return await lookup?.(request)
  } catch (error) {
    console.error('[ossia] A lookup in proxy.ts failed, so this request is not measured:', error)
    return undefined
  }
}

const isPageLoad = (request: NextRequest) =>
  request.method === 'GET' && (request.headers.get('accept') ?? '').includes('text/html')

const isCrawler = (request: NextRequest) =>
  /bot\b|crawl|spider|slurp|facebookexternalhit|headlesschrome|lighthouse/i.test(
    request.headers.get('user-agent') ?? '',
  )

/** Add our header to the request Next.js is about to render, keeping any changes your proxy made. */
function forward(request: NextRequest, response: NextResponse, value: string) {
  const list = 'x-middleware-override-headers'
  const existing = response.headers.get(list)
  if (existing !== null) {
    response.headers.set(list, `${existing},${HEADER}`)
    response.headers.set(`x-middleware-request-${HEADER}`, value)
    return
  }
  const headers = new Headers(request.headers)
  headers.set(HEADER, value)
  for (const [name, text] of NextResponse.next({ request: { headers } }).headers) {
    if (name !== 'x-middleware-next') response.headers.set(name, text)
  }
}
