import { describe, expect, it } from 'vitest'
import { assign, unitKey } from '../src/core/assign.ts'
import { type Config, parseConfig } from '../src/core/config.ts'
import { buildReport, DAY, type DayCount, type Run } from '../src/core/report.ts'

describe('assign', () => {
  const test = { id: 'pricing-card', version: 1 }

  it('never changes, because people would switch variant if it did', () => {
    const keys = ['ada', 'grace', 'alan', 'edsger', 'barbara', 'donald'].map((id) => unitKey('visitor', id))
    expect(keys[0]).toMatchInlineSnapshot(`"69a503cb3a199c890cfaf19b9b4f7820"`)
    expect(keys.map((key) => assign(test, key)).join('')).toMatchInlineSnapshot(`"AABABB"`)
  })

  it('splits evenly, and independently between tests', () => {
    const keys = Array.from({ length: 20_000 }, (_, i) => unitKey('visitor', String(i)))
    const inB = keys.filter((key) => assign(test, key) === 'B')
    const inBoth = inB.filter((key) => assign({ id: 'hero', version: 1 }, key) === 'B')
    expect(inB.length / keys.length).toBeCloseTo(0.5, 1)
    expect(inBoth.length / inB.length).toBeCloseTo(0.5, 1)
  })

  it('keeps visitors and accounts apart', () => {
    expect(unitKey('visitor', '1')).not.toBe(unitKey('account', '1'))
  })
})

describe('parseConfig', () => {
  it('fills in defaults', () => {
    const { tests, confidence } = parseConfig({ tests: { hero: { file: 'src/Hero.tsx' } } })
    expect(confidence).toBe(0.95)
    expect(tests).toEqual([
      { id: 'hero', file: 'src/Hero.tsx', goal: 'engaged', version: 1, unit: 'visitor', days: 28, window: 7 },
    ])
  })

  it.each<[string, Config]>([
    ['goals.paid: must be "server" or "browser"', { goals: { paid: 'client' } }],
    ['tests.hero.goal: "paid" is not declared', { tests: { hero: { file: 'a.tsx', goal: 'paid' } } }],
    ['tests.hero.days: must be a whole number', { tests: { hero: { file: 'a.tsx', days: 1.5 } } }],
    ['tests.b.file: a.tsx already belongs', { tests: { a: { file: 'a.tsx' }, b: { file: 'a.tsx' } } }],
    ['suffixes: must be two different', { suffixes: ['_A', '_A'] }],
    ['confidence: must be between', { confidence: 95 }],
  ])('explains %s', (message, config) => {
    expect(() => parseConfig(config)).toThrow(message)
  })
})

describe('buildReport', () => {
  const run: Run = {
    id: 'pricing-card',
    version: 1,
    goal: 'signup',
    unit: 'visitor',
    days: 28,
    window: 7,
    startedAt: 0,
    stoppedAt: null,
  }
  const counts = (a: [number, number], b: [number, number]): DayCount[] => [
    { day: 0, variant: 'A', people: a[0], goals: { signup: a[1] } },
    { day: 0, variant: 'B', people: b[0], goals: { signup: b[1], paid: 3 } },
  ]
  const clear = counts([4218, 178], [4194, 210])

  it('holds the suggestion back until the last window closes', () => {
    const at = (day: number) => buildReport(run, clear, 0.95, day * DAY)
    expect([at(27), at(34), at(35)].map((r) => [r.status, r.suggestion])).toEqual([
      ['running', null],
      ['settling', null],
      ['finished', 'B'],
    ])
  })

  it('suggests keeping A when B is worse', () => {
    expect(buildReport(run, counts([4194, 210], [4218, 178]), 0.95, 99 * DAY).suggestion).toBe('A')
  })

  it('suggests nothing when the odds fall short', () => {
    expect(buildReport(run, counts([100, 10], [100, 12]), 0.95, 99 * DAY).suggestion).toBeNull()
  })

  it('suggests nothing when the split is uneven or the test was stopped early', () => {
    const uneven = buildReport(run, counts([4218, 178], [3000, 250]), 0.95, 99 * DAY)
    const stopped = buildReport({ ...run, stoppedAt: 3 * DAY }, clear, 0.95, 99 * DAY)
    expect([uneven.suggestion, stopped.suggestion]).toEqual([null, null])
    expect([uneven.warnings.length, stopped.warnings.length]).toEqual([1, 1])
  })

  it('lists other goals after the primary one', () => {
    expect(buildReport(run, clear, 0.95, 0).goals.map((goal) => goal.goal)).toEqual(['signup', 'paid'])
  })

  it('copes with an empty variant', () => {
    const [goal] = buildReport(run, counts([1, 0], [0, 0]), 0.95, 0).goals
    expect(goal).toMatchObject({ b: { rate: null }, odds: null, difference: null })
  })
})
