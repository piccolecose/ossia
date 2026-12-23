import { count, percent } from '../core/format.ts'
import type { Report } from '../core/report.ts'
import type { Count } from '../core/stats.ts'

const WIDTH = 480
const HEIGHT = 180
const LEFT = 44
const RIGHT = 8
const TOP = 8
const BOTTOM = 24

/** Conversion rate so far, day by day, which shows whether the result has settled. */
export function Chart({ goal, daily }: { goal: string; daily: Report['daily'] }) {
  const points = running(daily)
  const top = niceCeiling(Math.max(...points.flatMap(({ a, b }) => [rate(a), rate(b)])))
  const x = (index: number) => LEFT + (index / (points.length - 1)) * (WIDTH - LEFT - RIGHT)
  const y = (value: number) => TOP + (1 - value / top) * (HEIGHT - TOP - BOTTOM)
  const line = (side: 'a' | 'b') => points.map((point, i) => `${x(i)},${y(rate(point[side]))}`).join(' ')
  const step = (WIDTH - LEFT - RIGHT) / (points.length - 1)
  const [first, last] = [points[0], points.at(-1)]

  return (
    <figure>
      <figcaption>
        Rate of {goal} so far, by the day people joined
        <span>
          <i className="ossia-a" /> A <i className="ossia-b" /> B
        </span>
      </figcaption>
      <svg
        viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
        role="img"
        aria-label={`Rate of ${goal} over time. Table below.`}
      >
        {[0, top / 2, top].map((value) => (
          <g key={value}>
            <line className="ossia-grid" x1={LEFT} x2={WIDTH - RIGHT} y1={y(value)} y2={y(value)} />
            <text x={LEFT - 6} y={y(value) + 4} textAnchor="end">
              {Number((value * 100).toFixed(2))}%
            </text>
          </g>
        ))}
        <text x={LEFT} y={HEIGHT - 6}>
          {first?.date}
        </text>
        <text x={WIDTH - RIGHT} y={HEIGHT - 6} textAnchor="end">
          {last?.date}
        </text>
        <polyline className="ossia-line-a" points={line('a')} />
        <polyline className="ossia-line-b" points={line('b')} />
        {points.map(({ date, a, b }, i) => (
          <g key={date} className="ossia-day">
            <rect x={x(i) - step / 2} y={0} width={step} height={HEIGHT - BOTTOM} />
            <line x1={x(i)} x2={x(i)} y1={TOP} y2={HEIGHT - BOTTOM} />
            <title>{`${date}\nA ${percent(rate(a))}\nB ${percent(rate(b))}`}</title>
          </g>
        ))}
      </svg>
      <details>
        <summary>Daily numbers</summary>
        <table>
          <thead>
            <tr>
              <th scope="col">Joined</th>
              <th scope="col">A</th>
              <th scope="col">B</th>
            </tr>
          </thead>
          <tbody>
            {daily.map(({ date, a, b }) => (
              <tr key={date}>
                <th scope="row">{date}</th>
                <td>{fraction(a)}</td>
                <td>{fraction(b)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </figure>
  )
}

/** Turn daily counts into totals up to each day. */
function running(daily: Report['daily']): Report['daily'] {
  const total = { a: { people: 0, conversions: 0 }, b: { people: 0, conversions: 0 } }
  return daily.map(({ date, a, b }) => {
    total.a = add(total.a, a)
    total.b = add(total.b, b)
    return { date, ...total }
  })
}

const add = (x: Count, y: Count) => ({
  people: x.people + y.people,
  conversions: x.conversions + y.conversions,
})
const rate = ({ people, conversions }: Count) => (people === 0 ? 0 : conversions / people)
const fraction = ({ people, conversions }: Count) => `${count(conversions)} of ${count(people)}`

/** Round up to 1, 2 or 5 times a power of ten, so the axis has clean labels. */
function niceCeiling(value: number): number {
  if (value <= 0) return 0.01
  const power = 10 ** Math.floor(Math.log10(value))
  return Math.min(1, ([1, 2, 5, 10].find((step) => step * power >= value) ?? 10) * power)
}
