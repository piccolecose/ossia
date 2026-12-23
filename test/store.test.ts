import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import type { Test } from '../src/core/config.ts'
import { DAY } from '../src/core/report.ts'
import { createStore, type Store } from '../src/server/store.ts'
import { sqlSchema, tableNames } from '../src/server/tables.ts'
import { databases, type Opened } from './databases.ts'

const NOW = Date.UTC(2026, 11, 23, 12)
const card: Test = {
  id: 'card',
  file: 'src/Card.tsx',
  goal: 'signup',
  version: 1,
  unit: 'visitor',
  days: 28,
  window: 7,
}

describe.each(Object.entries(databases))('store on %s', (_, open) => {
  let opened: Opened
  let store: Store
  const rows = async (table: string) => (await opened.database.query(`select * from ${table}`, [])).length

  beforeAll(async () => {
    opened = open()
    for (const table of tableNames) await opened.database.query(`drop table if exists ${table}`, [])
    for (const sql of sqlSchema(opened.database.dialect)) await opened.database.query(sql, [])
    store = createStore(opened.database)
  })
  beforeEach(async () => {
    for (const table of tableNames) await opened.database.query(`delete from ${table}`, [])
  })
  afterAll(() => opened.close())

  it('keeps the settings a test started with', async () => {
    const first = await store.startRun(card, NOW)
    const second = await store.startRun({ ...card, goal: 'other', days: 5 }, NOW + DAY)
    expect(first).toEqual({
      id: 'card',
      version: 1,
      goal: 'signup',
      unit: 'visitor',
      days: 28,
      window: 7,
      startedAt: NOW,
      stoppedAt: null,
      results: null,
    })
    expect(second).toEqual(first)
  })

  it('counts each person once, however often events arrive', async () => {
    const run = await store.startRun(card, NOW)
    const event = { id: 'signup-1', visitor: 'ada', goal: 'signup', at: NOW + 1 }
    await Promise.all(Array.from({ length: 8 }, () => store.enrol(run, 'ada', 'A', NOW)))
    await Promise.all(Array.from({ length: 8 }, () => store.record(event)))
    await store.record({ ...event, id: 'signup-2' })
    expect(await rows('ossia_events')).toBe(2)
    expect(await store.count(run)).toEqual([
      { day: Math.floor(NOW / DAY), variant: 'A', people: 1, goals: { signup: 1 } },
    ])
  })

  it('counts goals inside the window only', async () => {
    const run = await store.startRun(card, NOW)
    const end = NOW + 7 * DAY
    const times = { before: NOW - 1, start: NOW, last: end - 1, end }
    for (const [visitor, at] of Object.entries(times)) {
      await store.enrol(run, visitor, 'B', NOW)
      await store.record({ id: visitor, visitor, goal: 'signup', at })
    }
    expect(await store.count(run)).toMatchObject([{ people: 4, goals: { signup: 2 } }])
  })

  it('matches accounts and visitors separately', async () => {
    const visitors = await store.startRun(card, NOW)
    const accounts = await store.startRun({ ...card, id: 'editor', unit: 'account' }, NOW)
    await store.enrol(visitors, 'v1', 'A', NOW)
    await store.enrol(accounts, 'a1', 'B', NOW)
    await store.record({ id: '1', visitor: 'v1', account: 'a1', goal: 'signup', at: NOW })
    await store.record({ id: '2', account: 'v1', goal: 'signup', at: NOW })
    expect(await store.count(visitors)).toMatchObject([{ variant: 'A', goals: { signup: 1 } }])
    expect(await store.count(accounts)).toMatchObject([{ variant: 'B', goals: { signup: 1 } }])
  })

  it('keeps totals and deletes individual rows when a test finishes', async () => {
    const run = await store.startRun(card, NOW)
    await store.enrol(run, 'ada', 'A', NOW)
    await store.record({ id: '1', visitor: 'ada', goal: 'signup', at: NOW })
    const before = await store.count(run)

    expect(await store.prune(NOW + 35 * DAY - 1)).toEqual({ finished: [] })
    expect(await rows('ossia_enrolments')).toBe(1)
    const pruned = await Promise.all([store.prune(NOW + 35 * DAY), store.prune(NOW + 35 * DAY)])
    expect(pruned.flatMap((result) => result.finished)).toContain('card')
    expect([await rows('ossia_enrolments'), await rows('ossia_events')]).toEqual([0, 0])

    const [finished] = await store.readRuns()
    expect(finished?.results).toEqual(before)
  })

  it('credits leaving a page to the test on that page', async () => {
    const hero = await store.startRun({ ...card, id: 'hero' }, NOW)
    const run = await store.startRun(card, NOW)
    for (const each of [hero, run]) await store.enrol(each, 'ada', 'A', NOW)
    await store.record({ id: '1', visitor: 'ada', goal: 'engaged:hero', at: NOW })
    await store.record({ id: '2', visitor: 'ada', goal: 'signup', at: NOW })
    expect(await store.count(hero)).toMatchObject([{ goals: { engaged: 1, signup: 1 } }])
    expect(await store.count(run)).toMatchObject([{ goals: { signup: 1 } }])
    expect(await store.count(run)).not.toMatchObject([{ goals: { engaged: 1 } }])
  })

  it('saves nothing about people who are in no test', async () => {
    expect(await store.record({ id: '1', visitor: 'stranger', goal: 'signup', at: NOW })).toBe(false)
    expect(await rows('ossia_events')).toBe(0)
  })

  it('deletes any number of rows', async () => {
    const run = await store.startRun(card, NOW)
    const people = Array.from({ length: 1_100 }, (_, i) => `v${i}`)
    await Promise.all(people.map((visitor) => store.enrol(run, visitor, 'A', NOW)))
    await store.prune(NOW + 35 * DAY)
    expect(await rows('ossia_enrolments')).toBe(0)
    expect((await store.readRuns())[0]?.results).toMatchObject([{ people: 1_100 }])
  })

  it('keeps events that another test still needs', async () => {
    const short = await store.startRun({ ...card, days: 1, window: 1 }, NOW)
    const long = await store.startRun({ ...card, id: 'hero' }, NOW)
    await store.enrol(short, 'ada', 'A', NOW)
    await store.enrol(long, 'ada', 'A', NOW)
    await store.record({ id: '1', visitor: 'ada', goal: 'signup', at: NOW })
    await store.prune(NOW + 3 * DAY)
    expect(await rows('ossia_events')).toBe(1)
    expect(await store.count(long)).toMatchObject([{ goals: { signup: 1 } }])
  })

  it('ignores people who join after a test is stopped', async () => {
    const run = await store.startRun(card, NOW)
    await store.enrol(run, 'ada', 'A', NOW)
    await store.enrol(run, 'grace', 'A', NOW + 2000)
    await store.stopRun(run, NOW + 1000)
    await store.stopRun(run, NOW + 9000)
    const [stopped] = await store.readRuns()
    expect(stopped?.stoppedAt).toBe(NOW + 1000)
    expect(stopped && (await store.count(stopped))).toMatchObject([{ people: 1 }])
  })

  it('forgets someone completely', async () => {
    const run = await store.startRun(card, NOW)
    for (const visitor of ['ada', 'grace']) {
      await store.enrol(run, visitor, 'A', NOW)
      await store.record({ id: visitor, visitor, goal: 'signup', at: NOW })
    }
    await store.forget(['ada'])
    expect([await rows('ossia_enrolments'), await rows('ossia_events')]).toEqual([1, 1])
  })
})
