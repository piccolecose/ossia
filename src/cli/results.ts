import { count, describeGoal, describeOdds, describeStatus, percent } from '../core/format.ts'
import type { GoalReport, Report } from '../core/report.ts'
import { bold, caution, dim, indent, table, variantStyle } from './terminal.ts'

const BAR = 24

export function formatReport(report: Report): string {
  const [primary, ...others] = report.goals
  const facts = [['Goal', primary.goal], ...describeGoal(primary)]
  if (report.suggestion) facts.push(['Suggested', bold(report.suggestion)])
  const sections = [
    rates(primary, report.unit === 'account' ? 'accounts' : 'people'),
    table(facts.map(([label = '', fact = '']) => [dim(label), fact])),
    ...(others.length > 0 ? [otherGoals(others)] : []),
    ...report.warnings.map((warning) => `${caution('!')} ${warning}`),
  ]
  const title = `${bold(`${report.id} v${report.version}`)}  ${dim(describeStatus(report))}`
  return [title, ...sections.map(indent)].join('\n\n')
}

/** Both bars start at zero and share a scale, so their lengths can be compared. */
function rates({ a, b }: GoalReport, people: string): string {
  const longest = Math.max(a.rate ?? 0, b.rate ?? 0)
  const row = (variant: 'A' | 'B', { rate, conversions, people: seen }: GoalReport['a']) => {
    const filled = longest > 0 ? Math.round(((rate ?? 0) / longest) * BAR) : 0
    const colour = variantStyle[variant]
    const bar = colour('━'.repeat(filled)) + dim('─'.repeat(BAR - filled))
    return [colour(variant), bar, bold(percent(rate)), `${count(conversions)} of ${count(seen)} ${people}`]
  }
  return table([row('A', a), row('B', b)])
}

function otherGoals(goals: GoalReport[]): string {
  const header = ['Other goals', 'A', 'B', 'Odds B is better'].map((title) => dim(title))
  const rows = goals.map(({ goal, a, b, odds }) => [
    goal,
    percent(a.rate),
    percent(b.rate),
    odds === null ? 'n/a' : describeOdds(odds),
  ])
  return table([header, ...rows], 'right')
}
