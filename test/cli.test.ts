import { execFileSync, spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { stripVTControlCharacters } from 'node:util'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { fromSqlite } from '../src/adapters/sqlite.ts'
import { findProxyProblem, MATCHER } from '../src/cli/proxy.ts'
import { drizzleSchema, prismaSchema, sqlSchema } from '../src/cli/schema.ts'
import { wrapNextConfig } from '../src/cli/setup.ts'
import { DAY } from '../src/core/report.ts'
import { createStore } from '../src/server/store.ts'

const REPO = join(import.meta.dirname, '..')
let root: string

const write = (path: string, content: string) => {
  mkdirSync(dirname(join(root, path)), { recursive: true })
  writeFileSync(join(root, path), content)
}
const read = (path: string) => readFileSync(join(root, path), 'utf8')

function ossia(...args: string[]) {
  const { DATABASE_URL: _, ...env } = process.env
  const { status, stdout, stderr } = spawnSync(
    'node',
    ['--disable-warning=ExperimentalWarning', join(REPO, 'src/cli/main.ts'), ...args],
    { cwd: root, encoding: 'utf8', env: { ...env, NO_COLOR: '1' } },
  )
  return { status, out: stripVTControlCharacters(stdout), err: stripVTControlCharacters(stderr) }
}

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'ossia-cli-'))
  symlinkSync(join(REPO, 'node_modules'), join(root, 'node_modules'))
  write('package.json', JSON.stringify({ dependencies: { next: '16', 'drizzle-orm': '1' } }))
  write('tsconfig.json', '{ "compilerOptions": { "paths": { "@/*": ["./src/*"] } } }')
  write('src/app/page.tsx', 'export default function Page() { return null }\n')
  write('next.config.ts', 'const nextConfig = { reactStrictMode: true }\n\nexport default nextConfig\n')
})
afterEach(() => rmSync(root, { recursive: true }))

describe('init', () => {
  it('sets up a Drizzle project, and changes nothing the second time', () => {
    write('drizzle.config.ts', `export default { dialect: 'mysql', schema: './src/db/schema.ts' }\n`)
    write('src/db/schema.ts', 'export const users = {}\n')
    write('src/db/index.ts', `import { drizzle } from 'drizzle-orm/mysql2'\nexport const db = drizzle('')\n`)

    expect(ossia('init', '--dry-run').status).toBe(0)
    expect(() => read('ossia.json')).toThrow()
    expect(ossia('init', '--yes')).toMatchObject({ status: 0, err: '' })

    expect(read('src/ossia.server.ts')).toMatchInlineSnapshot(`
      "import { fromDrizzle } from 'ossia/drizzle'
      import { createOssia } from 'ossia/server'
      import { db } from '@/db'
      import config from '../ossia.json'

      export const ossia = createOssia({
        config,
        database: fromDrizzle(db),
      })

      export const { track } = ossia
      "
    `)
    expect(read('src/app/api/ossia/route.ts')).toMatchInlineSnapshot(`
      "import { ossia } from '@/ossia.server'

      export const POST = ossia.handler
      "
    `)
    expect(read('src/proxy.ts')).toMatchInlineSnapshot(`
      "import { ossiaProxy } from 'ossia/proxy'
      import ossia from '../ossia.json'

      export default ossiaProxy(ossia)

      // Pages and API routes, but not static files. "/" is listed for sites with a basePath.
      export const config = { matcher: ['/', '/((?!_next/|.*\\\\..*).*)'] }
      "
    `)
    expect(read('next.config.ts')).toMatchInlineSnapshot(`
      "import { withOssia } from 'ossia/next'
      const nextConfig = { reactStrictMode: true }

      export default withOssia(nextConfig)
      "
    `)
    expect(read('src/db/schema.ts')).toContain(`export * from './ossia'`)
    expect(read('src/db/ossia.ts')).toContain('drizzle-orm/mysql-core')

    expect(ossia('init', '--dry-run').out).toContain('Every file is already in place.')
  })

  it('adds models to a Prisma schema', () => {
    write('package.json', JSON.stringify({ dependencies: { next: '16', '@prisma/client': '7' } }))
    write('prisma/schema.prisma', 'datasource db {\n  provider = "postgresql"\n}\n')
    write('src/lib/prisma.ts', 'export const prisma = new PrismaClient()\n')
    ossia('init', '--yes')
    expect(read('src/ossia.server.ts')).toContain(`fromPrisma(prisma, 'postgres')`)
    expect(read('src/ossia.server.ts')).toContain(`from '@/lib/prisma'`)
    expect(read('prisma/schema.prisma')).toContain('model OssiaTests')
  })

  it('writes JavaScript for a JavaScript project', () => {
    rmSync(join(root, 'tsconfig.json'))
    write('jsconfig.json', '{ "compilerOptions": { "paths": { "@/*": ["./src/*"] } } }')
    write('drizzle.config.js', `export default { dialect: 'postgresql', schema: './src/db/schema.js' }`)
    write('src/db/schema.js', 'export const users = {}\n')
    expect(ossia('init', '--yes')).toMatchObject({ status: 0, err: '' })
    expect(read('src/app/api/ossia/route.js')).toContain(`from '@/ossia.server'`)
    expect(read('src/db/ossia.js')).toContain('drizzle-orm/pg-core')
    expect(read('src/db/schema.js')).toContain(`export * from './ossia'`)
  })

  it('finds the right client in a file without semicolons', () => {
    write('package.json', JSON.stringify({ dependencies: { next: '16', '@prisma/client': '7' } }))
    write('src/prisma.ts', `export const isDev = true\nexport const prisma = new PrismaClient()\n`)
    ossia('init', '--yes')
    expect(read('src/ossia.server.ts')).toContain('fromPrisma(prisma,')
  })

  it('explains what it cannot do safely', () => {
    write('drizzle.config.ts', `export default { dialect: 'postgresql', schema: './src/**/*.table.ts' }`)
    write('src/middleware.ts', 'export function middleware() {}\n')
    rmSync(join(root, 'next.config.ts'))
    write('next.config.mts', 'export default {}\n')
    const { out } = ossia('init', '--yes')
    expect(out).toContain(`schema: ['./src/**/*.table.ts', './src/db/ossia.ts']`)
    expect(out).toContain('middleware-to-proxy')
    expect(read('next.config.mts')).toContain('withOssia({})')
    expect(() => read('src/proxy.ts')).toThrow()
    expect(ossia('doctor').out).toContain('Rename src/middleware.ts')
  })

  it('leaves an existing proxy alone, and explains what to do', () => {
    write('src/proxy.ts', 'export default function proxy() {}\n')
    const { out } = ossia('init', '--yes')
    expect(read('src/proxy.ts')).toBe('export default function proxy() {}\n')
    expect(out).toContain('Do this yourself: Wrap the function in src/proxy.ts')
  })

  it('does not change anything without being told to', () => {
    expect(ossia('init')).toMatchObject({ status: 1, err: expect.stringContaining('--yes') })
    expect(() => read('ossia.json')).toThrow()
  })
})

describe('wrapNextConfig', () => {
  it.each([
    ['export default {}', 'export default withOssia({})'],
    ['export default withMDX(config)', 'export default withOssia(withMDX(config))'],
    ['export default { a: 1 } satisfies NextConfig', undefined],
    ['module.exports = {}', undefined],
  ])('%s', (source, expected) => {
    expect(wrapNextConfig(source)?.split('\n')[1]).toBe(expected)
  })
})

describe('a test from start to finish', () => {
  const card = 'export function Card({ name }: { name: string }) {\n  return <p>{name}</p>\n}\n'

  let git: (...args: string[]) => unknown

  beforeEach(() => {
    write('ossia.json', '{}\n')
    write('src/Card.tsx', card)
    write('.gitignore', 'node_modules\n*.db\n')
    git = (...args: string[]) =>
      execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t.test', ...args], {
        cwd: root,
        stdio: 'ignore',
      })
    git('init')
    git('add', '.')
    git('commit', '-m', 'start')
  })

  it('splits, reports, stops and promotes', async () => {
    const split = ossia('split', 'src/Card.tsx', '--goal', 'signup')
    expect(split).toMatchObject({ status: 0, err: '' })
    expect(split.out).toContain('Now edit src/Card_B.tsx')
    expect(ossia('list').out).toContain('signup')
    expect(ossia('check').status).toBe(0)

    const file = join(root, 'data.db')
    const db = new DatabaseSync(file)
    for (const sql of sqlSchema('sqlite')) db.exec(sql)
    const store = createStore(fromSqlite(db))
    const start = Date.now() - 3 * DAY
    const run = await store.startRun(
      { id: 'card', file: '', goal: 'signup', version: 1, unit: 'visitor', days: 28, window: 7 },
      start,
    )
    for (let i = 0; i < 200; i++) {
      await store.enrol(run, `v${i}`, i % 2 ? 'B' : 'A', start)
      if (i % 4 === 1 || i % 10 === 0)
        await store.record({ id: `${i}`, visitor: `v${i}`, goal: 'signup', at: start })
    }
    db.close()
    write('.env', `DATABASE_URL=file:${file}\n`)

    const report = ossia('report', 'card').out
    expect(report).toContain('card v1')
    expect(report).toMatch(/Rate +20\.00% +50\.00%/)
    expect(report).not.toContain('Suggested')
    expect(JSON.parse(ossia('report', 'card', '--json').out)).toMatchObject({ id: 'card', status: 'running' })
    expect(ossia('stop', 'card').status).toBe(0)
    expect(ossia('report', 'card').out).toContain('waiting for the last people')

    expect(ossia('promote', 'card').err).toContain('promote card B')
    const dry = ossia('promote', 'card', 'B', '--dry-run', '--no-check')
    expect(dry.out).toContain('would now be variant B')
    expect(ossia('promote', 'card', 'B', '--no-check').err).toContain('not committed')
    git('add', '.')
    git('commit', '-m', 'test')
    expect(ossia('promote', 'card', 'B', '--no-check').out).toContain('is now variant B')
    expect([read('src/Card.tsx'), JSON.parse(read('ossia.json')).tests]).toEqual([card, {}])
    expect(ossia('report').out).toContain('card v1 · B was kept')
    expect(ossia('split', 'src/Card.tsx').status).toBe(0)
    expect(JSON.parse(read('ossia.json'))).toMatchObject({
      tests: { card: { version: 2 } },
      finished: { card: { version: 1, kept: 'B' } },
    })
    expect(ossia('report', 'card').out).toContain('B was kept')
    expect(ossia('report', 'nope').err).toContain('There is no test called nope')
  })

  it('records a goal from clicks when the component has a data-goal', () => {
    write('src/Demo.tsx', 'export const Demo = () => <button data-goal="demo.opened">Go</button>\n')
    expect(ossia('split', 'src/Demo.tsx', '--goal', 'demo.opened').out).toContain('recorded by clicks')
    expect(JSON.parse(read('ossia.json')).goals).toEqual({ 'demo.opened': 'browser' })
  })

  it('fails the check when a generated file was removed', () => {
    ossia('split', 'src/Card.tsx')
    rmSync(join(root, 'src/Card.tsx'))
    expect(ossia('check')).toMatchObject({
      status: 1,
      out: expect.stringContaining('src/Card.tsx is out of date'),
    })
    expect(ossia('generate').status).toBe(0)
    expect(ossia('check').status).toBe(0)
  })
})

describe('findProxyProblem', () => {
  const use = `import { ossiaProxy } from 'ossia/proxy'\nexport default ossiaProxy(tests, { proxy })\n`

  it.each([
    ['nothing from ossia', 'export function proxy() {}', 'ossia init'],
    ['a named export that wins over the default', `${use}export function proxy() {}`, 'Remove `export`'],
    ['an API route left out', `${use}export const config = { matcher: '/((?!api|_next).*)' }`, '/api/ossia'],
    ['only some pages', `${use}export const config = { matcher: ['/', '/shop/:path*'] }`, '/api/ossia'],
  ])('notices %s', (_, source, message) => {
    expect(findProxyProblem(source)).toContain(message)
  })

  it.each([
    ['no matcher', `${use}function proxy() {}`],
    ['our matcher', `${use}export const config = { matcher: ${MATCHER} }`],
    ['a path pattern', `${use}export const config = { matcher: ['/:path*'] }`],
    ['a source', `${use}export const config = { matcher: [{ source: '/api/:path*' }, '/'] }`],
    ['a named export', 'export const proxy = ossiaProxy(tests)'],
  ])('accepts %s', (_, source) => {
    expect(findProxyProblem(source)).toBeUndefined()
  })
})

describe('errors', () => {
  it.each([
    [['nope'], 'There is no command called nope'],
    [['split'], 'Expected a component file'],
    [['split', 'src/app/page.tsx', '--nope'], "Unknown option '--nope'"],
    [['split', 'src/app/page.tsx', '--goal', 'Sign Up'], '--goal cannot be "Sign Up"'],
    [['schema', '--dialect', 'oracle'], '--dialect cannot be oracle'],
    [['report'], 'DATABASE_URL is not set'],
  ])('%j explains itself', (args, message) => {
    write('ossia.json', '{}\n')
    const { status, err } = ossia(...args)
    expect(status).toBe(1)
    expect(err).toContain(message)
    expect(err.trim().split('\n')).toHaveLength(2)
  })
})

describe('schema', () => {
  it('writes the same columns for every kind of project', () => {
    const names = (text: string) => new Set(text.match(/\b(?:ossia|[a-z]+)(?:_[a-z]+)+\b/g))
    for (const dialect of ['postgres', 'mysql', 'sqlite'] as const) {
      const sql = names(sqlSchema(dialect).join('\n'))
      expect(sql.size).toBeGreaterThan(12)
      expect(names(drizzleSchema(dialect))).toEqual(sql)
      expect(names(prismaSchema(dialect))).toEqual(sql)
    }
  })
})
