import { createHash, timingSafeEqual } from 'node:crypto'
import type { Report } from '../core/report.ts'
import { decode, HEADER, type Identity } from './identity.ts'

const MAX_BYTES = 2_048
/** Short tokens can be guessed. */
export const MIN_TOKEN = 16

interface Actions {
  enrol(identity: Identity, event: { id: string; version: number; waited: number }): Promise<string>
  /** Resolves to null when the browser is not allowed to record the goal. */
  goal(identity: Identity, goal: string, testId?: string): Promise<unknown>
  stop(id: string): Promise<void>
  may(): Promise<boolean>
  reports(filter: { id?: string; version?: number }): Promise<Report[]>
  onError(error: unknown): void
}

/** Receives events from the browser and the dashboard's "stop" button, and sends results to `ossia report --url`. */
export function createHandler(actions: Actions) {
  return async (request: Request): Promise<Response> => {
    if (request.method === 'GET') return results(request)
    if (!isSameOrigin(request)) return reply(403, 'Requests must come from this site')
    if (Number(request.headers.get('content-length') ?? 0) > MAX_BYTES) return reply(413, 'Too large')
    const body = await request.text()
    if (body.length > MAX_BYTES) return reply(413, 'Too large')

    try {
      const type = request.headers.get('content-type') ?? ''
      if (type.startsWith('application/x-www-form-urlencoded')) return await stop(request, body)
      return await receive(request, parse(body))
    } catch (error) {
      actions.onError(error)
      return reply(503, 'Could not record this')
    }
  }

  async function results(request: Request) {
    const token = process.env.OSSIA_TOKEN
    if (token && token.length < MIN_TOKEN) {
      actions.onError(new Error(`OSSIA_TOKEN needs at least ${MIN_TOKEN} characters`))
    }
    if (!hasToken(request, token)) return reply(401, 'The token is missing or wrong')
    const query = new URL(request.url).searchParams
    const [id, version] = [query.get('test') ?? undefined, Number(query.get('version')) || undefined]
    try {
      const reports = await actions.reports({ id, version })
      return Response.json(reports, { headers: { 'cache-control': 'no-store' } })
    } catch (error) {
      actions.onError(error)
      return reply(503, 'The results could not be read from the database')
    }
  }

  async function receive(request: Request, event: Record<string, unknown>) {
    const identity = decode(request.headers.get(HEADER))
    if (!identity) {
      actions.onError(new Error('proxy.ts did not run for /api/ossia. Check the "matcher" in proxy.ts.'))
      return reply(500, 'proxy.ts did not run for this route')
    }
    const { id, version, waited, goal } = event
    if (typeof goal === 'string') {
      const result = await actions.goal(identity, goal, typeof id === 'string' ? id : undefined)
      return result === null ? reply(403, 'Not a browser goal') : accepted()
    }
    if (typeof id !== 'string' || typeof version !== 'number') {
      return reply(400, 'Expected a goal or a test')
    }
    // During a deploy, an older server may not know a new test yet. The browser tries again on 404.
    return (await actions.enrol(identity, { id, version, waited: Number(waited) || 0 })) === 'unknown test'
      ? reply(404, 'No such test')
      : accepted()
  }

  async function stop(request: Request, body: string) {
    if (!(await actions.may())) return reply(403, 'Not allowed')
    const id = new URLSearchParams(body).get('stop')
    if (!id) return reply(400, 'Expected a test')
    await actions.stop(id)
    return new Response(null, { status: 303, headers: { location: request.headers.get('referer') ?? '/' } })
  }
}

/** Only someone who knows `OSSIA_TOKEN` can read results this way. Nobody can if it is not set. */
function hasToken(request: Request, token: string | undefined): boolean {
  const given = request.headers.get('authorization')?.replace(/^Bearer /i, '')
  if (!token || token.length < MIN_TOKEN || !given) return false
  const digest = (text: string) => createHash('sha256').update(text).digest()
  return timingSafeEqual(digest(token), digest(given))
}

function parse(body: string): Record<string, unknown> {
  try {
    const value: unknown = JSON.parse(body)
    return typeof value === 'object' && value !== null ? { ...value } : {}
  } catch {
    return {}
  }
}

function isSameOrigin(request: Request): boolean {
  const site = request.headers.get('sec-fetch-site')
  if (site) return site === 'same-origin'
  const origin = request.headers.get('origin')
  const host = request.headers.get('x-forwarded-host') ?? request.headers.get('host')
  return origin !== null && URL.canParse(origin) && new URL(origin).host === host
}

const accepted = () => new Response(null, { status: 202 })
const reply = (status: number, error: string) => Response.json({ error }, { status })
