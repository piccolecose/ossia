import { buildReport, DAY, type DayCount } from '../src/core/report.ts'

const run = {
  id: 'hero',
  version: 1,
  goal: 'signup',
  unit: 'visitor',
  days: 28,
  window: 7,
  startedAt: Date.UTC(2026, 10, 13),
  stoppedAt: null,
} as const

const days: DayCount[] = [
  { day: run.startedAt / DAY, variant: 'A', people: 1_489, goals: { signup: 181, engaged: 792 } },
  { day: run.startedAt / DAY, variant: 'B', people: 1_511, goals: { signup: 250, engaged: 861 } },
]

/** The results shown in the README and the docs. */
export const sample = buildReport(run, days, 0.95, Date.UTC(2026, 11, 20))
