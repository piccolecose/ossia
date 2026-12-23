import type { Test, Variant } from './config.ts'
import { type Count, interval, odds, risk, splitChance } from './stats.ts'

export const DAY = 86_400_000

/** What the database holds about one version of a test. Times are in milliseconds. */
export interface Run extends Omit<Test, 'file'> {
  startedAt: number
  stoppedAt: number | null
}

/** People who joined on one day, and how many of them went on to reach each goal. */
export interface DayCount {
  day: number
  variant: Variant
  people: number
  goals: Record<string, number>
}

export interface Side extends Count {
  rate: number | null
}

export interface GoalReport {
  goal: string
  a: Side
  b: Side
  /** B's rate minus A's. */
  difference: number | null
  /** 95% interval for the difference. */
  interval: [number, number] | null
  /** Probability that B is better. */
  odds: number | null
  /** Rate you would expect to lose by choosing the leader if it is really worse. */
  risk: number | null
}

export interface Report {
  id: string
  version: number
  goal: string
  unit: string
  /** `settling` means closed to new people while the last ones finish their window. */
  status: 'running' | 'settling' | 'finished'
  startedAt: string
  /** When the numbers become final. */
  finalAt: string
  stoppedEarly: boolean
  /** The primary goal comes first. */
  goals: [GoalReport, ...GoalReport[]]
  /** Set only on a finished test that clears the confidence bar. */
  suggestion: Variant | null
  /** The variant chosen with `ossia promote`, once that has happened. */
  kept: Variant | null
  warnings: string[]
  daily: { date: string; a: Count; b: Count }[]
}

/** When a test stops taking new people. */
export const closesAt = (run: Run) => Math.min(run.stoppedAt ?? Infinity, run.startedAt + run.days * DAY)

/** When everyone has had their full window. */
export const finalAt = (run: Run) => closesAt(run) + run.window * DAY

export function buildReport(
  run: Run,
  days: DayCount[],
  confidence: number,
  now: number,
  kept: Variant | null = null,
): Report {
  const status = now >= finalAt(run) ? 'finished' : now >= closesAt(run) ? 'settling' : 'running'
  const stoppedEarly = run.stoppedAt !== null && run.stoppedAt < run.startedAt + run.days * DAY
  const others = new Set(days.flatMap((day) => Object.keys(day.goals)))
  others.delete(run.goal)

  const primary = goalReport(run.goal, days)
  const warnings = []
  if (splitChance(primary.a.people, primary.b.people) < 0.001) {
    warnings.push(
      `The split is uneven (${primary.a.people} A, ${primary.b.people} B). One variant may be failing to load, so do not trust these results.`,
    )
  }
  if (stoppedEarly) warnings.push('Stopped early, so the numbers may flatter whichever variant was ahead.')

  return {
    id: run.id,
    version: run.version,
    goal: run.goal,
    unit: run.unit,
    status,
    startedAt: new Date(run.startedAt).toISOString(),
    finalAt: new Date(finalAt(run)).toISOString(),
    stoppedEarly,
    goals: [primary, ...[...others].toSorted().map((goal) => goalReport(goal, days))],
    suggestion: status === 'finished' && warnings.length === 0 ? leader(primary, confidence) : null,
    kept,
    warnings,
    daily: daily(run.goal, days),
  }
}

function leader(goal: GoalReport, confidence: number): Variant | null {
  if (goal.odds === null) return null
  if (goal.odds >= confidence) return 'B'
  return goal.odds <= 1 - confidence ? 'A' : null
}

function goalReport(goal: string, days: DayCount[]): GoalReport {
  const a = side(goal, days, 'A')
  const b = side(goal, days, 'B')
  if (a.rate === null || b.rate === null) {
    return { goal, a, b, difference: null, interval: null, odds: null, risk: null }
  }
  return {
    goal,
    a,
    b,
    difference: b.rate - a.rate,
    interval: interval(a, b),
    odds: odds(a, b),
    risk: b.rate >= a.rate ? risk(b, a) : risk(a, b),
  }
}

function side(goal: string, days: DayCount[], variant: Variant): Side {
  const count = { people: 0, conversions: 0 }
  for (const day of days) {
    if (day.variant !== variant) continue
    count.people += day.people
    count.conversions += day.goals[goal] ?? 0
  }
  return { ...count, rate: count.people === 0 ? null : count.conversions / count.people }
}

function daily(goal: string, days: DayCount[]): Report['daily'] {
  const byDay = Map.groupBy(days, (day) => day.day)
  return [...byDay]
    .toSorted(([a], [b]) => a - b)
    .map(([day, counts]) => ({
      date: new Date(day * DAY).toISOString().slice(0, 10),
      a: side(goal, counts, 'A'),
      b: side(goal, counts, 'B'),
    }))
}
