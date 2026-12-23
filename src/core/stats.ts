export interface Count {
  people: number
  conversions: number
}

const Z95 = 1.959963984540054
const Z80 = 0.8416212335729143

/** Wilson score interval for one conversion rate. */
function wilson({ people: n, conversions }: Count): [number, number] {
  const p = conversions / n
  const scale = 1 + Z95 ** 2 / n
  const centre = p + Z95 ** 2 / (2 * n)
  const spread = Z95 * Math.sqrt((p * (1 - p)) / n + Z95 ** 2 / (4 * n * n))
  return [(centre - spread) / scale, (centre + spread) / scale]
}

/** 95% interval for B minus A, using Newcombe's method. */
export function interval(a: Count, b: Count): [number, number] {
  const pa = a.conversions / a.people
  const pb = b.conversions / b.people
  const [la, ua] = wilson(a)
  const [lb, ub] = wilson(b)
  return [pb - pa - Math.hypot(pb - lb, ua - pa), pb - pa + Math.hypot(ub - pb, pa - la)]
}

/** Probability that B's true rate is higher than A's, from uniform priors. */
export function odds(a: Count, b: Count): number {
  return chanceHigher(posterior(b), posterior(a))
}

/** Conversion rate you would expect to lose by choosing `chosen` if `other` is really better. */
export function risk(chosen: Count, other: Count): number {
  const c = posterior(chosen)
  const o = posterior(other)
  const mean = ([x, y]: Beta) => x / (x + y)
  const loss = mean(o) * chanceHigher([o[0] + 1, o[1]], c) - mean(c) * chanceHigher(o, [c[0] + 1, c[1]])
  return Math.max(0, loss)
}

/** Two-sided probability of a split this uneven if people really were divided equally. */
export function splitChance(a: number, b: number): number {
  const n = a + b
  const fewer = Math.min(a, b)
  let tail = 0
  for (let k = fewer; k >= 0; k--) {
    const term = Math.exp(logChoose(n, k) - n * Math.LN2)
    tail += term
    if (term < tail * 1e-12) break
  }
  return Math.min(1, 2 * tail)
}

/** Smallest absolute change a test is likely to spot: 80% power at 95% confidence. */
export function detectable(rate: number, people: number): number {
  const each = people / 2
  const needed = (change: number) => {
    const other = rate + change
    const pooled = (rate + other) / 2
    const noise = Z95 * Math.sqrt(2 * pooled * (1 - pooled))
    const signal = Z80 * Math.sqrt(rate * (1 - rate) + other * (1 - other))
    return ((noise + signal) / change) ** 2
  }
  let low = 0
  let high = 1 - rate
  for (let i = 0; i < 60; i++) {
    const middle = (low + high) / 2
    if (needed(middle) > each) low = middle
    else high = middle
  }
  return high
}

type Beta = [alpha: number, beta: number]

const posterior = ({ people, conversions }: Count): Beta => [conversions + 1, people - conversions + 1]

/** Exact P(X > Y) for two Beta distributions with whole-number parameters. */
function chanceHigher([ax, bx]: Beta, [ay, by]: Beta): number {
  let term = logBeta(ay, bx + by) - logBeta(ay, by)
  let total = 0
  for (let i = 0; i < ax; i++) {
    total += Math.exp(term)
    term += Math.log(((ay + i) * (bx + i)) / ((ay + i + bx + by) * (1 + i)))
  }
  return Math.min(1, total)
}

const logBeta = (a: number, b: number) => logGamma(a) + logGamma(b) - logGamma(a + b)
const logChoose = (n: number, k: number) => logGamma(n + 1) - logGamma(k + 1) - logGamma(n - k + 1)

/** Stirling's series, shifted up so that it is accurate for small values. */
function logGamma(x: number): number {
  let shift = 0
  while (x < 10) shift += Math.log(x++)
  const series = 1 / (12 * x) - 1 / (360 * x ** 3) + 1 / (1260 * x ** 5) - 1 / (1680 * x ** 7)
  return (x - 0.5) * Math.log(x) - x + 0.5 * Math.log(2 * Math.PI) + series - shift
}
