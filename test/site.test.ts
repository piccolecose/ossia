import { execFileSync } from 'node:child_process'
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, expect, it } from 'vitest'

let folder: string

beforeAll(() => {
  folder = mkdtempSync(join(tmpdir(), 'ossia-site-'))
  const eleventy = 'node_modules/@11ty/eleventy/cmd.cjs'
  execFileSync('node', [eleventy, '--config=site/eleventy.config.js', `--output=${folder}`, '--quiet'])
}, 30_000)
afterAll(() => rmSync(folder, { recursive: true, force: true }))

it('has no broken links, anchors or pictures', () => {
  const pages = (readdirSync(folder, { recursive: true }) as string[]).filter((file) =>
    file.endsWith('.html'),
  )
  const broken = pages.flatMap((page) => {
    const html = readFileSync(join(folder, page), 'utf8')
    return [...html.matchAll(/(?:href|src)="([^"]+)"/g)]
      .map(([, target = '']) => target)
      .filter((target) => !/^(https?:|mailto:)/.test(target))
      .filter((target) => {
        const [path = '', anchor] = target.split('#')
        const file = path === '' ? page : path.endsWith('/') ? `${path}index.html` : path
        if (!target.startsWith('/') && path !== '') return true
        if (!existsSync(join(folder, file))) return true
        return anchor !== undefined && !readFileSync(join(folder, file), 'utf8').includes(`id="${anchor}"`)
      })
      .map((target) => `${page} -> ${target}`)
  })
  expect(pages.length).toBeGreaterThan(14)
  expect(broken).toEqual([])
})
