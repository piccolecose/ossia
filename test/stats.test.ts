import { describe, expect, it } from 'vitest'
import { detectable, interval, odds, risk, splitChance } from '../src/core/stats.ts'

const a = { people: 4218, conversions: 178 }
const b = { people: 4194, conversions: 210 }

/** Reference value: integrate the two posteriors numerically. */
function integrate(x: typeof a, y: typeof a, value: (px: number, py: number) => number): number {
  const steps = 1500
  const weights = ({ people, conversions }: typeof a) => {
    const logs = Array.from({ length: steps }, (_, i) => {
      const p = (i + 0.5) / steps
      return conversions * Math.log(p) + (people - conversions) * Math.log(1 - p)
    })
    const top = Math.max(...logs)
    const raw = logs.map((log) => Math.exp(log - top))
    const sum = raw.reduce((s, w) => s + w, 0)
    return raw.map((w) => w / sum)
  }
  const wx = weights(x)
  const wy = weights(y)
  let total = 0
  for (let i = 0; i < steps; i++) {
    for (let j = 0; j < steps; j++) {
      total += (wx[i] ?? 0) * (wy[j] ?? 0) * value((i + 0.5) / steps, (j + 0.5) / steps)
    }
  }
  return total
}

describe('stats', () => {
  it('matches a published Newcombe interval', () => {
    // Newcombe (1998), table II, method 10: 56/70 against 48/80.
    const [low, high] = interval({ people: 80, conversions: 48 }, { people: 70, conversions: 56 })
    expect(low).toBeCloseTo(0.0524, 4)
    expect(high).toBeCloseTo(0.3339, 4)
  })

  it('agrees with numerical integration', () => {
    const small = { people: 40, conversions: 9 }
    const large = { people: 60, conversions: 21 }
    const higher = integrate(small, large, (x, y) => (y > x ? 1 : y === x ? 0.5 : 0))
    const loss = integrate(small, large, (x, y) => Math.max(x - y, 0))
    expect(odds(small, large)).toBeCloseTo(higher, 4)
    expect(risk(large, small)).toBeCloseTo(loss, 5)
  })

  it('reports the worked example from the docs', () => {
    expect(interval(a, b).map((x) => (x * 100).toFixed(2))).toEqual(['-0.11', '1.69'])
    expect(odds(a, b)).toBeCloseTo(0.957, 3)
  })

  it('is symmetric, and even when there is nothing to choose', () => {
    expect(odds(a, b) + odds(b, a)).toBeCloseTo(1, 9)
    expect(odds({ people: 0, conversions: 0 }, { people: 0, conversions: 0 })).toBeCloseTo(0.5, 9)
  })

  it('handles nobody and everybody converting', () => {
    expect(odds({ people: 50, conversions: 0 }, { people: 50, conversions: 50 })).toBeCloseTo(1, 9)
    expect(interval({ people: 50, conversions: 0 }, { people: 50, conversions: 0 })[1]).toBeGreaterThan(0)
  })

  it('stays accurate with a million people', () => {
    const rate = (conversions: number) => ({ people: 1_000_000, conversions })
    expect(odds(rate(50_000), rate(50_000))).toBeCloseTo(0.5, 6)
  })

  it('spots an uneven split', () => {
    expect(splitChance(4218, 4194)).toBeGreaterThan(0.5)
    expect(splitChance(4218, 3800)).toBeLessThan(0.001)
    expect(splitChance(0, 0)).toBe(1)
    expect(splitChance(3, 7)).toBeCloseTo(0.34375, 9)
  })

  it('says what a test can detect', () => {
    expect(detectable(0.0422, 20_000) / 0.0422).toBeCloseTo(0.197, 3)
  })
})

describe('with a lot of people', () => {
  it('stays exact and quick', () => {
    const a = { people: 1_000_000, conversions: 500_000 }
    const b = { people: 1_000_000, conversions: 501_000 }
    const start = performance.now()
    expect(odds(a, b) + odds(b, a)).toBeCloseTo(1, 6)
    expect(odds(a, b)).toBeCloseTo(0.9214, 3)
    expect(performance.now() - start).toBeLessThan(1_000)
  })
})
