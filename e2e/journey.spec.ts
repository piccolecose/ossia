import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { expect, type Page, test } from '@playwright/test'
import { appFolder } from './modes.ts'

const people = ['Hello Ada', 'Buy', 'Offer']

function query(sql: string): Record<string, unknown>[] {
  const db = new DatabaseSync(join(appFolder(test.info().project.name), 'data.db'), { timeout: 5_000 })
  try {
    return db.prepare(sql).all()
  } finally {
    db.close()
  }
}
const enrolments = () => query('select test_id, variant, unit_key from ossia_enrolments')
const goals = () => query('select goal from ossia_events order by goal').map(({ goal }) => goal)
const tested = async (page: Page) => {
  const main = page.locator('main')
  for (const label of people) await expect(main).toContainText(new RegExp(`${label} [AB]`))
  const text = await main.innerText()
  return people.map((label) => new RegExp(`${label} ([AB])`).exec(text)?.[1])
}

// The last test's page can still be sending, so clear until nothing more arrives.
test.beforeEach(async () => {
  await expect(async () => {
    query('delete from ossia_enrolments')
    query('delete from ossia_events')
    await new Promise((resolve) => setTimeout(resolve, 300))
    expect([...enrolments(), ...goals()]).toEqual([])
  }).toPass()
})

test('someone sees one variant of each component, and keeps it', async ({ page }) => {
  const problems: string[] = []
  page.on('console', (message) => message.type() === 'error' && problems.push(message.text()))
  await page.goto('./')
  const first = await tested(page)
  await expect.poll(() => enrolments().length).toBe(3)

  await page.reload()
  expect(await tested(page)).toEqual(first)
  await page.waitForTimeout(500)
  const saved = Object.fromEntries(enrolments().map(({ test_id, variant }) => [test_id, variant]))
  expect(saved).toEqual({ hero: first[0], buy: first[1], offer: first[2] })
  expect(problems).toEqual([])
})

test('both variants are given out', async ({ browser }) => {
  const seen = new Set<string | undefined>()
  for (let i = 0; i < 20 && seen.size < 2; i++) {
    const page = await browser.newPage()
    await page.goto('./')
    seen.add((await tested(page))[0])
    await page.close()
  }
  expect(seen).toEqual(new Set(['A', 'B']))
})

test('the rest of the page does not wait for the test', async ({ browser }) => {
  const page = await browser.newPage({ javaScriptEnabled: false })
  await page.goto('./')
  await expect(page.getByRole('button', { name: 'Open the demo' })).toBeVisible()
  await page.close()
})

test('a client component keeps its state', async ({ page }) => {
  await page.goto('./')
  await expect(async () => {
    await page.getByRole('button', { name: /^Buy/ }).click()
    await expect(page.getByRole('button', { name: /^Buy [AB] [1-9]/ })).toBeVisible({ timeout: 500 })
  }).toPass()
})

test('a link that was only prefetched does not count, but following it does', async ({ page }) => {
  await page.goto('./')
  await expect.poll(() => enrolments().length).toBe(3)
  await page.waitForTimeout(1_000)
  expect(enrolments().map(({ test_id }) => test_id)).not.toContain('pricing-page')
  expect(goals()).toEqual([])

  await page.getByRole('link', { name: 'Pricing' }).click()
  await expect(page.getByRole('heading')).toHaveText(/Pricing [AB]/)
  await expect(page).toHaveTitle('Prices')
  await expect.poll(() => enrolments().map(({ test_id }) => test_id)).toContain('pricing-page')
  await expect.poll(goals).toEqual(['engaged:buy', 'engaged:hero', 'engaged:offer'])

  // Arriving does not count as leaving. Going somewhere else does.
  await page.goBack()
  await page.goForward()
  await expect(page.getByRole('heading')).toHaveText(/Pricing [AB]/)
  expect(goals()).not.toContain('engaged:pricing-page')
  await page.getByRole('link', { name: 'Sign up' }).click()
  await expect.poll(goals).toContain('engaged:pricing-page')
})

test('a goal reached before seeing the test does not count', async ({ page }) => {
  await page.goto('./signup')
  await page.getByRole('button', { name: 'Create account' }).click()
  await page.waitForTimeout(1_000)
  await page.getByRole('link', { name: 'Home' }).click()
  await expect.poll(() => enrolments().length).toBe(3)
  expect(goals()).toEqual([])
})

test('goals are recorded from the server and the browser', async ({ page }) => {
  await page.goto('./')
  await expect.poll(() => enrolments().length).toBe(3)
  await page.getByRole('button', { name: 'Open the demo' }).click()
  await expect.poll(goals).toEqual(['demo.opened'])
  await page.goto('./signup')
  await page.getByRole('button', { name: 'Create account' }).click()
  await expect.poll(goals).toContain('signup')

  await page.goto('./ossia')
  const hero = page.getByRole('region', { name: 'hero' })
  await expect(hero.getByRole('row', { name: /^signup/ })).toContainText('100.00%')
})

test('opting out deletes everything and stops measuring', async ({ page }) => {
  await page.goto('./')
  await expect.poll(() => enrolments().length).toBe(3)
  await page.goto('./signup')
  await page.getByRole('button', { name: 'Do not measure me' }).click()
  // The cookie comes with the reply, which leaving the page too soon would cancel.
  await expect.poll(async () => (await page.context().cookies())[0]?.value).toBe('off')
  expect(enrolments()).toEqual([])
  await page.goto('./')
  expect(await tested(page)).toEqual(['A', 'A', 'A'])
  await page.waitForTimeout(500)
  expect(enrolments()).toEqual([])
})

test('?ossia=B previews a variant, and records nothing', async ({ page }) => {
  for (const variant of ['A', 'B']) {
    await page.goto(`./?ossia=${variant}`)
    expect(await tested(page)).toEqual([variant, variant, variant])
  }
  await page.getByRole('button', { name: 'Open the demo' }).click()
  await page.waitForTimeout(500)
  expect(enrolments()).toEqual([])
  expect(goals()).toEqual([])
})

test('pages still work when the database does not', async ({ page }) => {
  query('alter table ossia_enrolments rename to hidden')
  try {
    await page.goto('./')
    await tested(page)
  } finally {
    query('alter table hidden rename to ossia_enrolments')
  }
  // The browser tries again after a second.
  await expect.poll(() => enrolments().length, { timeout: 10_000 }).toBe(3)
})

test('the page that sets the cookie is not cached', async ({ request }) => {
  const response = await request.get('./signup', { headers: { accept: 'text/html' } })
  expect(response.headers()['set-cookie']).toMatch(/^ossia=[\w-]{36};.*HttpOnly/i)
  expect(response.headers()['cache-control']).toContain('no-store')
})

test('the dashboard can stop a test', async ({ page }) => {
  await page.goto('./')
  await expect.poll(() => enrolments().length).toBe(3)
  await page.goto('./ossia')
  const offer = page.getByRole('region', { name: 'offer' })
  await offer.getByRole('button', { name: 'Stop measuring' }).click()
  await expect(offer).toContainText('waiting for the last people')
  await expect(offer.getByRole('button')).toHaveCount(0)
  query("update ossia_tests set stopped_at = null where id = 'offer'")
})

test('results can be read with the token, and only with it', async ({ page, request }) => {
  await page.goto('./')
  await expect.poll(() => enrolments().length).toBe(3)
  expect((await request.get('./api/ossia')).status()).toBe(401)
  const response = await request.get('./api/ossia?test=hero', {
    headers: { authorization: 'Bearer e2e-token-for-tests' },
  })
  expect(await response.json()).toMatchObject([{ id: 'hero', status: 'running' }])
})
