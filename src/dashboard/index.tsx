import { connection } from 'next/server'
import { Suspense } from 'react'
import { count, describeGoal, describeStatus, percent } from '../core/format.ts'
import type { Report } from '../core/report.ts'
import type { Ossia } from '../server/index.tsx'
import { Chart } from './chart.tsx'
import { css } from './styles.ts'

type Source = Pick<Ossia, 'authorize' | 'reports'>

/** Results for every test. Shows nothing unless `authorize` in `createOssia` returns true. */
export function Dashboard({ ossia }: { ossia: Source }) {
  return (
    <Suspense>
      <Results ossia={ossia} />
    </Suspense>
  )
}

async function Results({ ossia }: { ossia: Source }) {
  await connection() // Never build this page ahead of time.
  if (!(await ossia.authorize())) return <p>You do not have access to test results.</p>
  const reports = await ossia.reports().catch((error: unknown) => {
    console.error('[ossia]', error)
    return null
  })
  if (!reports) return <p>The results could not be read from the database. The server log says why.</p>
  return (
    <div className="ossia">
      <style>{css}</style>
      {reports.length === 0 && <p>No results yet. They appear once someone has seen a test.</p>}
      {reports.map((report) => (
        <Test key={report.id} report={report} />
      ))}
    </div>
  )
}

function Test({ report }: { report: Report }) {
  const [primary, ...others] = report.goals
  const details = describeGoal(primary)
  if (report.suggestion) details.push(['Suggested', report.suggestion])
  return (
    <section aria-labelledby={`ossia-${report.id}`}>
      <header>
        <h2 id={`ossia-${report.id}`}>
          {report.id} <small>v{report.version}</small>
        </h2>
        <p>{describeStatus(report)}</p>
        {report.status === 'running' && !report.kept && <StopButton id={report.id} />}
      </header>
      {report.warnings.map((warning) => (
        <p key={warning} role="note">
          <strong>Check this:</strong> {warning}
        </p>
      ))}
      <div className="ossia-columns">
        <div>
          <Goals report={report} />
          {details.length > 0 && (
            <dl>
              {details.map(([label, value]) => (
                <div key={label}>
                  <dt>{label}</dt>
                  <dd>{value}</dd>
                </div>
              ))}
            </dl>
          )}
          {others.length > 0 && (
            <p className="ossia-quiet">The first goal decides. The others are for context.</p>
          )}
        </div>
        {report.daily.length > 1 && <Chart goal={report.goal} daily={report.daily} />}
      </div>
    </section>
  )
}

function Goals({ report }: { report: Report }) {
  const [{ a, b }] = report.goals
  return (
    <table>
      <thead>
        <tr>
          <th scope="col">{report.unit === 'account' ? 'Accounts' : 'People'}</th>
          <th scope="col">
            <i className="ossia-a" /> A · {count(a.people)}
          </th>
          <th scope="col">
            <i className="ossia-b" /> B · {count(b.people)}
          </th>
        </tr>
      </thead>
      <tbody>
        {report.goals.map((goal) => (
          <tr key={goal.goal}>
            <th scope="row">{goal.goal}</th>
            {[goal.a, goal.b].map((side, index) => (
              <td key={index === 0 ? 'a' : 'b'}>
                {percent(side.rate)} <small>{count(side.conversions)}</small>
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  )
}

const StopButton = ({ id }: { id: string }) => (
  <form method="post" action={process.env.OSSIA_ENDPOINT ?? '/api/ossia'}>
    <button
      type="submit"
      name="stop"
      value={id}
      title="Visitors still see both variants until you promote one"
    >
      Stop measuring
    </button>
  </form>
)
