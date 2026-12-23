import type { Test, Variant } from '../core/config.ts'
import { closesAt, DAY, type DayCount, finalAt, type Run } from '../core/report.ts'
import type { Database, Row, Value } from './database.ts'

/** A test version as stored. `results` is set once it has finished and its individual rows are gone. */
export interface StoredRun extends Run {
  results: DayCount[] | null
}

export interface GoalEvent {
  id: string
  visitor?: string
  account?: string
  goal: string
  at: number
}

export type Store = ReturnType<typeof createStore>

/** Every query ossia makes, written once for all three dialects. */
export function createStore(db: Database) {
  const insert = (table: string, values: Record<string, Value>) => {
    const columns = Object.keys(values)
    const ignore =
      db.dialect === 'mysql'
        ? `on duplicate key update ${columns[0]} = ${columns[0]}`
        : 'on conflict do nothing'
    const marks = columns.map(() => '?').join(', ')
    return db.query(
      `insert into ${table} (${columns.join(', ')}) values (${marks}) ${ignore}`,
      Object.values(values),
    )
  }

  const readRuns = async (where = '', params: Value[] = []) => {
    const rows = await db.query(
      `select * from ossia_tests ${where} order by started_at desc, version desc`,
      params,
    )
    return rows.map(toRun)
  }

  return {
    readRuns,

    /** Record a test the first time anyone sees it. Its settings are fixed from then on. */
    async startRun(test: Test, now: number): Promise<StoredRun> {
      await insert('ossia_tests', {
        id: test.id,
        version: test.version,
        goal: test.goal,
        unit: test.unit,
        days: test.days,
        window_days: test.window,
        started_at: now,
      })
      const [run] = await readRuns('where id = ? and version = ?', [test.id, test.version])
      if (!run) throw new Error(`Could not start ${test.id}`)
      return run
    },

    async stopRun(run: Run, now: number) {
      await db.query(
        'update ossia_tests set stopped_at = ? where id = ? and version = ? and stopped_at is null',
        [now, run.id, run.version],
      )
    },

    async enrol(run: Run, key: string, variant: Variant, at: number) {
      await insert('ossia_enrolments', {
        test_id: run.id,
        version: run.version,
        unit_key: key,
        variant,
        day: Math.floor(at / DAY),
        enrolled_at: at,
      })
    },

    async record({ id, visitor, account, goal, at }: GoalEvent) {
      await insert('ossia_events', {
        id,
        visitor_key: visitor ?? null,
        account_key: account ?? null,
        goal,
        occurred_at: at,
      })
    },

    async forget(keys: string[]) {
      for (const key of keys) {
        await db.query('delete from ossia_enrolments where unit_key = ?', [key])
        await db.query('delete from ossia_events where visitor_key = ? or account_key = ?', [key, key])
      }
    },

    async count(run: StoredRun): Promise<DayCount[]> {
      return run.results ?? countRows(db, run)
    },

    /** Save the totals of finished tests, then delete every individual row that is no longer needed. */
    async prune(now: number): Promise<{ finished: string[] }> {
      const runs = await readRuns()
      const finished = []
      for (const run of runs) {
        if (now < finalAt(run)) continue
        if (!run.results) {
          await db.query(
            'update ossia_tests set results = ? where id = ? and version = ? and results is null',
            [JSON.stringify(await countRows(db, run)), run.id, run.version],
          )
          finished.push(run.id)
        }
        await db.query('delete from ossia_enrolments where test_id = ? and version = ?', [
          run.id,
          run.version,
        ])
      }

      const open = runs.filter((run) => now < finalAt(run)).map((run) => run.startedAt)
      await db.query('delete from ossia_events where occurred_at < ?', [Math.min(now, ...open)])
      // Goals reached by people who are in no test are only kept in case their enrolment is on its way.
      await db.query(
        `delete from ossia_events where occurred_at < ? and not exists (
          select 1 from ossia_enrolments e where e.unit_key = ossia_events.visitor_key
        ) and not exists (
          select 1 from ossia_enrolments e where e.unit_key = ossia_events.account_key
        )`,
        [now - DAY],
      )
      return { finished }
    },
  }
}

async function countRows(db: Database, run: Run): Promise<DayCount[]> {
  const inTest = 'e.test_id = ? and e.version = ? and e.enrolled_at < ?'
  const params = [run.id, run.version, closesAt(run)]
  const people = await db.query(
    `select e.day, e.variant, count(*) as people from ossia_enrolments e
     where ${inTest} group by e.day, e.variant`,
    params,
  )
  const reached = await db.query(
    `select e.day, e.variant, v.goal, count(distinct e.unit_key) as people
     from ossia_enrolments e join ossia_events v
       on v.${run.unit}_key = e.unit_key
       and v.occurred_at >= e.enrolled_at and v.occurred_at < e.enrolled_at + ${run.window * DAY}
     where ${inTest} group by e.day, e.variant, v.goal`,
    params,
  )

  const days = new Map<string, DayCount>()
  for (const row of people) {
    const variant = row.variant === 'B' ? 'B' : 'A'
    days.set(`${row.day}${variant}`, { day: Number(row.day), variant, people: Number(row.people), goals: {} })
  }
  for (const row of reached) {
    const day = days.get(`${row.day}${row.variant}`)
    if (day) day.goals[String(row.goal)] = Number(row.people)
  }
  return [...days.values()]
}

const toRun = (row: Row): StoredRun => ({
  id: String(row.id),
  version: Number(row.version),
  goal: String(row.goal),
  unit: row.unit === 'account' ? 'account' : 'visitor',
  days: Number(row.days),
  window: Number(row.window_days),
  startedAt: Number(row.started_at),
  stoppedAt: row.stopped_at === null ? null : Number(row.stopped_at),
  results: row.results === null ? null : JSON.parse(String(row.results)),
})
