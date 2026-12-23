import type { GoalReport, Report } from './report.ts'

const whole = new Intl.NumberFormat('en')
export const count = (value: number) => whole.format(value)
export const percent = (value: number | null) => (value === null ? 'n/a' : `${(value * 100).toFixed(2)}%`)
const points = (value: number) => `${value < 0 ? '−' : '+'}${Math.abs(value * 100).toFixed(2)}`
const day = (iso: string) => iso.slice(0, 10)

export function describeStatus(report: Report): string {
  if (report.kept) return `${report.kept} was kept`
  if (report.status === 'finished') return `finished ${day(report.finalAt)}`
  const waiting = report.status === 'settling' ? 'waiting for the last people' : 'running'
  return `${waiting}, final on ${day(report.finalAt)}`
}

/** Never claims certainty. */
export function describeOdds(odds: number): string {
  if (odds > 0.999) return 'over 99.9%'
  if (odds < 0.001) return 'under 0.1%'
  return `${(odds * 100).toFixed(odds > 0.99 || odds < 0.01 ? 1 : 0)}%`
}

/** The facts about one goal, as short lines. */
export function describeGoal({ difference, interval, odds, risk }: GoalReport): string[][] {
  if (difference === null || interval === null || odds === null || risk === null) return []
  const leader = difference >= 0 ? 'B' : 'A'
  return [
    [
      'Difference',
      `${points(difference)} points (95% interval ${points(interval[0])} to ${points(interval[1])})`,
    ],
    ['Odds B is better', describeOdds(odds)],
    [
      'Expected loss',
      `${risk < 0.0001 ? 'under 0.01' : (risk * 100).toFixed(2)} points if you choose ${leader}`,
    ],
  ]
}
