import { styleText } from 'node:util'
import type { GoalReport, Report } from './report.ts'

export const bold = (text: string) => styleText('bold', text)
export const dim = (text: string) => styleText('dim', text)

const whole = new Intl.NumberFormat('en')
export const count = (value: number) => whole.format(value)
export const percent = (value: number | null) => (value === null ? 'n/a' : `${(value * 100).toFixed(2)}%`)
const points = (value: number) => `${value < 0 ? '−' : '+'}${Math.abs(value * 100).toFixed(2)}`
const day = (iso: string) => iso.slice(0, 10)

/** Line columns up. The first is always on the left. */
export function table(rows: string[][], align: 'left' | 'right' = 'right'): string {
  const widths = rows[0]?.map((_, i) => Math.max(...rows.map((row) => (row[i] ?? '').length))) ?? []
  return rows
    .map((row) =>
      row
        .map((cell, i) =>
          i === 0 || align === 'left' ? cell.padEnd(widths[i] ?? 0) : cell.padStart(widths[i] ?? 0),
        )
        .join('   ')
        .trimEnd(),
    )
    .join('\n')
}

export function describeStatus(report: Report): string {
  if (report.kept) return `${report.kept} was kept`
  if (report.status === 'finished') return `finished ${day(report.finalAt)}`
  const waiting = report.status === 'settling' ? 'waiting for the last people' : 'running'
  return `${waiting}, final on ${day(report.finalAt)}`
}

/** Never claims certainty. */
function describeOdds(odds: number): string {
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

export function formatReport(report: Report): string {
  const [primary, ...others] = report.goals
  const people = report.unit === 'account' ? 'Accounts' : 'People'
  const details = describeGoal(primary)
  if (report.suggestion) details.push(['Suggested', report.suggestion])
  const sections = [
    `${bold(`${report.id} v${report.version}`)} ${dim(`· ${describeStatus(report)}`)}`,
    table([
      ['', 'A', 'B'],
      [people, count(primary.a.people), count(primary.b.people)],
      [primary.goal, count(primary.a.conversions), count(primary.b.conversions)],
      ['Rate', percent(primary.a.rate), percent(primary.b.rate)],
    ]),
    ...(details.length > 0 ? [list(details)] : []),
    ...(others.length > 0
      ? [
          table([
            ['Other goals', 'A', 'B', 'Odds B is better'],
            ...others.map((goal) => [
              goal.goal,
              percent(goal.a.rate),
              percent(goal.b.rate),
              goal.odds === null ? 'n/a' : describeOdds(goal.odds),
            ]),
          ]),
        ]
      : []),
    ...report.warnings.map((warning) => `! ${warning}`),
  ]
  return sections.join('\n\n')
}

/** Label and value pairs, one per line. */
export function list(rows: string[][]): string {
  const width = Math.max(...rows.map(([label = '']) => label.length))
  return rows.map(([label = '', value = '']) => `${label.padEnd(width)}   ${value}`).join('\n')
}
