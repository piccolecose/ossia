import { createHash, randomUUID } from 'node:crypto'
import { cookies, headers } from 'next/headers'
import { unstable_rethrow } from 'next/navigation'
import type { ReactNode } from 'react'
import { ChoicesProvider } from '../browser/context.tsx'
import { assign, unitKey } from '../core/assign.ts'
import { type Config, ENGAGED, parseConfig, type Test } from '../core/config.ts'
import { closesAt } from '../core/report.ts'
import { COOKIE, OPT_OUT_SECONDS, OPTED_OUT } from './cookie.ts'
import type { Database } from './database.ts'
import { createHandler } from './handler.ts'
import { choose, decode, HEADER, type Identity } from './identity.ts'
import { readReports } from './reports.ts'
import { createStore, type StoredRun } from './store.ts'

export interface OssiaOptions<C extends Config> {
  /** The contents of `ossia.json`. */
  config: C
  database: Database
  /** Who may see results and stop tests in the dashboard. Until you set this, only `next dev` shows them. */
  authorize?: () => boolean | Promise<boolean>
  /** Called when something could not be recorded. Defaults to `console.error`. */
  onError?: (error: unknown) => void
}

export interface TrackOptions {
  /** Your own ID for this event, so that retries count once. */
  id?: string
  /** Account it belongs to. Needed where there is no signed-in request, such as a webhook. */
  account?: string
  /** A value from `ossia.visitor()` that you saved earlier. */
  visitor?: string
}

export type TrackResult = { ok: true } | { ok: false; reason: 'unknown goal' | 'not measured' | 'failed' }

export { ownDatabase } from './own.ts'

const TIMEOUT = 2_000
const MINUTE = 60_000

export type Ossia = ReturnType<typeof createOssia>

export function createOssia<const C extends Config>({
  config,
  database,
  authorize,
  onError = (error) => console.error('[ossia]', error),
}: OssiaOptions<C>) {
  type Goal = Extract<keyof C['goals'], string>
  const project = parseConfig(config)
  const store = createStore(database)
  const runs = new Map<string, { run: StoredRun; readAt: number }>()
  let prunedAt = 0

  async function currentRun(test: Test, now: number): Promise<StoredRun> {
    const cached = runs.get(test.id)
    if (cached && now - cached.readAt < MINUTE) return cached.run
    const run = await store.startRun(test, now)
    runs.set(test.id, { run, readAt: now })
    return run
  }

  /** Finish tests in the background, so that nothing has to be scheduled. */
  function pruneSometimes(now: number) {
    if (now - prunedAt < 60 * MINUTE) return
    prunedAt = now
    store.prune(now).catch(onError)
  }

  async function enrol(identity: Identity, event: { id: string; version: number; waited: number }) {
    const test = project.tests.find((each) => each.id === event.id && each.version === event.version)
    if (!test) return 'unknown test'
    const key = identity[test.unit]
    if (!key) return 'not measured'
    const now = Date.now()
    // The browser says how long it took to get through, which is only believed within reason.
    const at = now - Math.min(Math.max(event.waited, 0), MINUTE)
    const run = await currentRun(test, now)
    if (at < closesAt(run)) await store.enrol(run, key, assign(test, key), at)
    pruneSometimes(now)
    return 'ok'
  }

  async function record(identity: Identity, goal: string, id?: string): Promise<TrackResult> {
    const { visitor, account } = identity
    if (project.tests.length === 0 || (!visitor && !account)) return { ok: false, reason: 'not measured' }
    const eventId = id ? createHash('sha256').update(`${goal}:${id}`).digest('hex') : randomUUID()
    const measured = await withTimeout(store.record({ id: eventId, visitor, account, goal, at: Date.now() }))
    return measured ? { ok: true } : { ok: false, reason: 'not measured' }
  }

  async function requestIdentity(): Promise<Identity | null> {
    try {
      return decode((await headers()).get(HEADER))
    } catch (error) {
      unstable_rethrow(error)
      return null
    }
  }

  const may = async () => (authorize ? authorize() : process.env.NODE_ENV === 'development')

  const ossia = {
    /** Record a goal. Never throws, so it cannot break the code around it. */
    async track(goal: Goal, options: TrackOptions = {}): Promise<TrackResult> {
      if (goal === ENGAGED || !project.goals.has(goal)) {
        onError(new Error(`"${goal}" is not declared in ossia.json`))
        return { ok: false, reason: 'unknown goal' }
      }
      const identity = (await requestIdentity()) ?? {}
      if (options.account) identity.account = unitKey('account', options.account)
      if (options.visitor) identity.visitor = options.visitor
      try {
        return await record(identity, goal, options.id)
      } catch (error) {
        onError(error)
        return { ok: false, reason: 'failed' }
      }
    },

    /** A reference to the current visitor, to save with an order and pass to `track` from its webhook. */
    async visitor(): Promise<string | undefined> {
      return (await requestIdentity())?.visitor
    },

    /** Delete the current visitor's data and stop measuring them. Call it from a Server Action. */
    async optOut() {
      const { visitor, account } = (await requestIdentity()) ?? {}
      const jar = await cookies()
      jar.set(COOKIE, OPTED_OUT, { httpOnly: true, maxAge: OPT_OUT_SECONDS, path: '/', sameSite: 'lax' })
      await store.forget([visitor, account].filter((key) => key !== undefined))
    },

    async optIn() {
      ;(await cookies()).delete(COOKIE)
    },

    /** Delete everything held about an account, for example when it is closed. */
    async forget({ account }: { account: string }) {
      await store.forget([unitKey('account', account)])
    },

    /** Results for the latest version of each test, or for one test. */
    reports: (filter?: { id?: string; version?: number }) => readReports(store, project, filter),

    /** Stop taking new people into a test. */
    async stop(id: string) {
      const [run] = await store.readRuns('where id = ?', [id])
      if (run) await store.stopRun(run, Date.now())
      runs.delete(id)
    },

    /** Finish tests whose time is up and delete their individual rows. Runs by itself while you have traffic. */
    prune: () => store.prune(Date.now()),

    authorize: may,

    /** Needed only on pages where a client component imports a tested component. */
    Provider({ children }: { children: ReactNode }) {
      const load = async () => {
        const identity = await requestIdentity()
        return Object.fromEntries(project.tests.map((test) => [test.id, choose(test, identity)]))
      }
      // Passed on unresolved, so that only the tested components wait for it.
      return <ChoicesProvider value={load()}>{children}</ChoicesProvider>
    },
  }

  const handler = createHandler({
    enrol: (identity, event) => withTimeout(enrol(identity, event)),
    async goal(identity, goal, testId) {
      if (goal === ENGAGED) {
        const known = project.tests.some((test) => test.id === testId)
        return known ? record(identity, `${ENGAGED}:${testId}`) : null
      }
      if (project.goals.get(goal) === 'browser') return record(identity, goal)
      if (process.env.NODE_ENV !== 'production') {
        console.warn(
          `[ossia] A click on data-goal="${goal}" was ignored. Declare it as "browser" in ossia.json.`,
        )
      }
      return null
    },
    stop: (id) => ossia.stop(id),
    may,
    reports: (filter) => ossia.reports(filter),
    onError,
  })
  return { ...ossia, /** Export this as `GET` and `POST` from `app/api/ossia/route.ts`. */ handler }
}

function withTimeout<T>(work: Promise<T>): Promise<T> {
  const { promise, reject } = Promise.withResolvers<never>()
  const timer = setTimeout(() => reject(new Error(`The database took longer than ${TIMEOUT} ms`)), TIMEOUT)
  return Promise.race([work, promise]).finally(() => clearTimeout(timer))
}
