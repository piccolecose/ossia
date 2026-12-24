import { execFileSync, spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { stripVTControlCharacters } from 'node:util'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { fromSqlite } from '../src/adapters/sqlite.ts'
import { commands } from '../src/cli/commands.ts'
import { findProxyProblem, MATCHER } from '../src/cli/proxy.ts'
import { formatReport } from '../src/cli/results.ts'
import { drizzleSchema, prismaSchema } from '../src/cli/schema.ts'
import { wrapNextConfig } from '../src/cli/setup.ts'
import { buildReport, DAY } from '../src/core/report.ts'
import { createStore } from '../src/server/store.ts'
import { sqlSchema } from '../src/server/tables.ts'
import { PG } from './databases.ts'
import { sample } from './sample.ts'

const REPO = join(import.meta.dirname, '..')
let root: string

const write = (path: string, content: string) => {
  mkdirSync(dirname(join(root, path)), { recursive: true })
  writeFileSync(join(root, path), content)
}
const read = (path: string) => readFileSync(join(root, path), 'utf8')

function ossia(...args: string[]) {
  const { DATABASE_URL: _, OSSIA_DATABASE_URL: __, ...env } = process.env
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
  it('can give ossia its own user, and changes nothing the second time', () => {
    write('src/app/layout.tsx', '')
    write('package.json', JSON.stringify({ dependencies: { next: '16', 'drizzle-orm': '1', postgres: '3' } }))
    const { out } = ossia('init', '--yes', '--own-user')
    expect(out).toContain('npx ossia database --apply')
    expect(out).not.toContain('npm install')
    expect(read('src/ossia.server.ts')).toMatchInlineSnapshot(`
      "import { fromPg } from '@piccolecose/ossia/pg'
      import postgres from 'postgres'
      import { createOssia, ownDatabase } from '@piccolecose/ossia/server'
      import config from '../ossia.json'

      export const ossia = createOssia({
        config,
        database: ownDatabase((url) => fromPg(postgres(url, { max: 3 }))),
        // Who may see results at /ossia. Without this, they only show in development.
        // authorize: async () => (await getUser())?.role === 'admin',
      })

      export const { track } = ossia
      "
    `)
    expect(read('src/app/ossia/page.tsx')).toMatchInlineSnapshot(`
      "import { Dashboard } from '@piccolecose/ossia/dashboard'
      import { ossia } from '@/ossia.server'

      export const metadata = { title: 'Test results', robots: { index: false } }

      export default function Page() {
        return <Dashboard ossia={ossia} />
      }
      "
    `)
    expect(ossia('init', '--dry-run').out).toContain('Every file is already in place.')
  })

  it.each([
    [['pg'], 'postgres', 'new Pool(', '@types/pg'],
    [[], 'postgres', 'postgres(url', 'npm install postgres'],
    [['mysql2'], 'mysql', 'createPool(', 'npx ossia database'],
  ])('uses the driver a project has: %s', (drivers, dialect, code, next) => {
    const dependencies = Object.fromEntries(['next', ...drivers].map((name) => [name, '16']))
    write('package.json', JSON.stringify({ dependencies }))
    expect(ossia('init', '--yes', '--own-user', '--dialect', dialect).out).toContain(next)
    expect(read('src/ossia.server.ts')).toContain(code)
  })

  it.each([
    [{ pg: '8' }, 'new Pool()', `fromPg(client)`],
    [{ pg: '8' }, 'globalThis.pool ?? new pg.Pool({ max: 5 })', `fromPg(client)`],
    [{ postgres: '3' }, `postgres(process.env.URL!)`, `fromPg(client)`],
    [{ mysql2: '3' }, `createPool('')`, `fromMysql(client)`],
    [{ 'better-sqlite3': '13' }, `new Database('app.db')`, `fromSqlite(client)`],
  ])('uses the client a project already has: %o', (dependencies, client, database) => {
    write('package.json', JSON.stringify({ dependencies: { next: '16', ...dependencies } }))
    write('src/lib/db.ts', `export const client = ${client}\n`)
    expect(ossia('init', '--yes').out).not.toContain('Point src/ossia.server.ts')
    expect(read('src/ossia.server.ts')).toContain(`import { client } from '@/lib/db'`)
    expect(read('src/ossia.server.ts')).toContain(`database: ${database}`)
  })

  it('shows how to move an existing setup to its own user, without editing it', () => {
    ossia('init', '--yes')
    const before = read('src/ossia.server.ts')
    expect(ossia('init', '--yes', '--own-user').out).toContain('Change the database in src/ossia.server.ts')
    expect(read('src/ossia.server.ts')).toBe(before)
    expect(ossia('init', '--own-user', '--yes', '--dialect', 'sqlite').err).toContain('SQLite has no users')
  })

  it('does not add a results page where there is one, or where it would have no layout', () => {
    expect(ossia('init', '--dry-run').out).toContain('Do this yourself: Add a page for results')
    write('src/app/admin/page.tsx', `import { Dashboard } from '@piccolecose/ossia/dashboard'\n`)
    expect(ossia('init', '--dry-run').out).not.toContain('a page for results')
  })

  it('sets up a Drizzle project, and changes nothing the second time', () => {
    write('drizzle.config.ts', `export default { dialect: 'mysql', schema: './src/db/schema.ts' }\n`)
    write('src/db/schema.ts', 'export const users = {}\n')
    write('src/db/index.ts', `import { drizzle } from 'drizzle-orm/mysql2'\nexport const db = drizzle('')\n`)

    expect(ossia('init', '--dry-run').status).toBe(0)
    expect(() => read('ossia.json')).toThrow()
    expect(ossia('init', '--yes')).toMatchObject({ status: 0, err: '' })

    expect(read('src/ossia.server.ts')).toMatchInlineSnapshot(`
      "import { fromDrizzle } from '@piccolecose/ossia/drizzle'
      import { createOssia } from '@piccolecose/ossia/server'
      import { db } from '@/db'
      import config from '../ossia.json'

      export const ossia = createOssia({
        config,
        database: fromDrizzle(db),
        // Who may see results at /ossia. Without this, they only show in development.
        // authorize: async () => (await getUser())?.role === 'admin',
      })

      export const { track } = ossia
      "
    `)
    expect(read('src/app/api/ossia/route.ts')).toMatchInlineSnapshot(`
      "import { ossia } from '@/ossia.server'

      export const GET = ossia.handler
      export const POST = ossia.handler
      "
    `)
    expect(read('src/proxy.ts')).toMatchInlineSnapshot(`
      "import { ossiaProxy } from '@piccolecose/ossia/proxy'
      import ossia from '../ossia.json'

      export default ossiaProxy(ossia)

      // Pages and API routes, but not static files. "/" is listed for sites with a basePath.
      export const config = { matcher: ['/', '/((?!_next/|.*\\\\..*).*)'] }
      "
    `)
    expect(read('next.config.ts')).toMatchInlineSnapshot(`
      "import { withOssia } from '@piccolecose/ossia/next'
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

  it('wraps the function in an existing proxy, so tests that call it keep working', () => {
    write(
      'src/proxy.ts',
      `import { NextResponse, type NextRequest } from 'next/server'

export async function proxy(request: NextRequest) {
  return NextResponse.next()
}

export const config = { matcher: ${MATCHER} }
`,
    )
    const { out } = ossia('init', '--yes')
    expect(read('src/proxy.ts')).toMatchInlineSnapshot(`
      "import { NextResponse, type NextRequest } from 'next/server'
      import { ossiaProxy } from '@piccolecose/ossia/proxy'
      import ossiaConfig from '../ossia.json'

      async function appProxy(request: NextRequest) {
        return NextResponse.next()
      }

      export const config = { matcher: ['/', '/((?!_next/|.*\\\\..*).*)'] }

      export const proxy = ossiaProxy(ossiaConfig, { proxy: appProxy })
      "
    `)
    expect(findProxyProblem(read('src/proxy.ts'))).toBeUndefined()
    expect(out).not.toContain('Do this yourself: Wrap')
  })

  it('warns about path checks that will now see every page', () => {
    write(
      'src/proxy.ts',
      `export function proxy(request) {\n  if (request.nextUrl.pathname.startsWith('/account')) return gate(request)\n  if (request.nextUrl.pathname.startsWith('/api/')) return cors(request)\n}\n`,
    )
    const { out } = ossia('init', '--yes')
    expect(out).toContain(`startsWith('/account') also matches pages such as /account-settings`)
    expect(out).not.toContain(`startsWith('/api/')`)
  })

  it('wraps a default export, and still asks for a matcher that reaches ossia', () => {
    write(
      'src/proxy.ts',
      `export default (request) => undefined\n\nexport const config = { matcher: ['/app/:path*', '/api/:path*'] }\n`,
    )
    const { out } = ossia('init', '--yes')
    expect(read('src/proxy.ts')).toMatchInlineSnapshot(`
      "import { ossiaProxy } from '@piccolecose/ossia/proxy'
      import ossiaConfig from '../ossia.json'

      const appProxy = (request) => undefined

      export const config = { matcher: ['/app/:path*', '/api/:path*'] }

      export default ossiaProxy(ossiaConfig, { proxy: appProxy })
      "
    `)
    expect(out).toContain('Do this yourself: Change the matcher in src/proxy.ts')
  })

  it('explains what to do with a proxy it cannot follow', () => {
    write('src/proxy.ts', 'function handler() {}\n\nexport { handler as proxy }\n')
    const { out } = ossia('init', '--yes')
    expect(read('src/proxy.ts')).toBe('function handler() {}\n\nexport { handler as proxy }\n')
    expect(out).toContain('Do this yourself: Wrap the function in src/proxy.ts')
    expect(out).toContain('export const proxy = ossiaProxy(ossia, { proxy: yourProxy })')
    expect(out).toContain('every page with a test')
  })

  it('lets the chosen people see results, once they have confirmed their email', () => {
    write(
      'package.json',
      JSON.stringify({ dependencies: { next: '16', 'drizzle-orm': '1', 'better-auth': '1' } }),
    )
    write('src/lib/auth.ts', 'export const auth = betterAuth({})\n')
    write('src/db/index.ts', 'export const db = drizzle(pool)\n')
    const { out } = ossia('init', '--yes', '--operators', 'Ana@example.com, bo@example.com')
    expect(read('src/ossia.server.ts')).toMatchInlineSnapshot(`
      "import { fromDrizzle } from '@piccolecose/ossia/drizzle'
      import { createOssia } from '@piccolecose/ossia/server'
      import { db } from '@/db'
      import { headers } from 'next/headers'
      import { auth } from '@/lib/auth'
      import config from '../ossia.json'

      const operators = (process.env.OSSIA_OPERATOR_EMAILS ?? '')
        .toLowerCase()
        .split(',')
        .map((email) => email.trim())
        .filter(Boolean)

      async function authorize() {
        const user = (await auth.api.getSession({ headers: await headers() }))?.user
        return Boolean(user?.emailVerified && operators.includes(user.email.toLowerCase()))
      }

      export const ossia = createOssia({
        config,
        database: fromDrizzle(db),
        // People in OSSIA_OPERATOR_EMAILS may see results at /ossia, once they have confirmed that address.
        authorize,
      })

      export const { track } = ossia
      "
    `)
    expect(read('.env.local')).toBe('OSSIA_OPERATOR_EMAILS=Ana@example.com,bo@example.com\n')
    expect(out).toContain('Set OSSIA_OPERATOR_EMAILS=Ana@example.com,bo@example.com where your app runs')
  })

  it('explains how to choose who sees results when it cannot tell how people sign in', () => {
    const { out } = ossia('init', '--yes', '--operators', 'ana@example.com')
    expect(out).toContain('Do this yourself: Choose who may see results at /ossia')
    expect(() => read('.env.local')).toThrow()
  })

  it('starts the first test', () => {
    write('src/components/Hero.tsx', 'export function Hero() { return <h1>Hi</h1> }\n')
    const { out } = ossia('init', '--yes', '--test', 'src/components/Hero.tsx', '--goal', 'signup')
    expect(out).toContain('Testing hero. Now edit src/components/Hero_B.tsx.')
    expect(out).toContain(`track('signup')`)
    expect(out).not.toContain('npx ossia split')
    expect(JSON.parse(read('ossia.json')).tests.hero).toMatchObject({ goal: 'signup' })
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

  it('says when a client component imports the tested one', () => {
    write(
      'src/List.tsx',
      `'use client'\nimport { Card } from './Card'\nexport const List = () => <Card name="a" />\n`,
    )
    const { out } = ossia('split', 'src/Card.tsx')
    expect(out).toContain('src/List.tsx is a client component')
    expect(out).toContain('<ossia.Provider>')
  })

  it('splits, reports, stops and promotes', { timeout: 30_000 }, async () => {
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
    expect(report).toMatch(/A .* 20\.00% [^]*B .* 50\.00%/)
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
    expect(ossia('report').out).toContain('card v1  B was kept')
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
  const use = `import { ossiaProxy } from '@piccolecose/ossia/proxy'\nexport default ossiaProxy(tests, { proxy })\n`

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
    [['split', 'src/app/page.tsx', '--nope'], 'There is no option --nope'],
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

describe('results', () => {
  it.each(['first-test', 'results'])('look the way docs/%s.md shows them', (page) => {
    const docs = readFileSync(join(REPO, `docs/${page}.md`), 'utf8')
    expect(docs).toContain(stripVTControlCharacters(formatReport(sample)))
  })
})

describe('help and errors', () => {
  it.each([
    [['reprot'], 'Did you mean `report`?'],
    [['report', '--josn'], 'Did you mean `--json`?'],
    [['report', 'heor'], 'Did you mean `hero`?'],
    [['banana'], 'Run `npx ossia`'],
  ])('suggests what was meant by %j', (args, advice) => {
    write('ossia.json', JSON.stringify({ tests: { hero: { file: 'Hero.tsx' } }, goals: {} }))
    write('.env', 'DATABASE_URL=file:app.db')
    const db = new DatabaseSync(join(root, 'app.db'))
    db.exec(sqlSchema('sqlite').join(';'))
    db.close()
    expect(ossia(...args)).toMatchObject({ status: 1, err: expect.stringContaining(advice) })
  })

  it('explains a database that has no tables, or does not answer', () => {
    write('ossia.json', '{}')
    write('app.db', '')
    expect(ossia('report', '--database', 'file:app.db').err).toContain('Run your migrations')
    const down = ossia('report', '--database', 'postgres://me:hunter2@127.0.0.1:1/app')
    expect(down.err).toBe(
      '✗ The database did not answer\n  Check that it is running, and that the address is right.\n',
    )
  })

  it('lists every command, and shows an example for each one that takes arguments', () => {
    const { out } = ossia()
    for (const name of Object.keys(commands)) expect(out).toContain(`\n  ${name}`)
    const bare = Object.values(commands).filter(({ usage, example }) => /[<[]/.test(usage) && !example)
    expect(bare).toEqual([])
    expect(ossia('help', 'split').out).toBe(ossia('split', '--help').out)
  })
})

describe('passwords', () => {
  it.each([
    'postgress://me:hunter2@db.test/app',
    'prisma+postgres://db.test/?api_key=hunter2',
    'postgres://me:hunter2@db.test:99999/app',
    'mysql://me:hunter2@db.test:99999/app',
    'mysql://me:hunter2@127.0.0.1:1/app',
  ])('never prints the one in %s', (url) => {
    write('ossia.json', '{}')
    write('.env', `DATABASE_URL=${url}\nOSSIA_DEBUG=1\n`)
    for (const command of [['report'], ['doctor'], ['database'], ['database', '--apply']]) {
      const { out, err } = ossia(...command)
      expect(out + err).not.toContain('hunter2')
    }
  })
})

describe('database', () => {
  it('prints statements that can be piped to a database client', () => {
    write('ossia.json', '{}')
    write('.env', 'DATABASE_URL=postgres://admin:pw@db.test/app\n')
    const { out } = ossia('database', '--name', 'ossia_staging')
    expect(out).toMatch(/^create schema ossia_staging authorization ossia_staging;$/m)
    expect(out).toMatch(/^-- OSSIA_DATABASE_URL=postgres:\/\/ossia_staging:[\w-]+@db\.test\/app$/m)
    expect(out).not.toContain('admin:')
  })

  it('is what doctor asks for, even if the main database would do', () => {
    ossia('init', '--yes', '--own-user')
    const db = new DatabaseSync(join(root, 'main.db'))
    for (const sql of sqlSchema('sqlite')) db.exec(sql)
    db.close()
    write('.env', 'DATABASE_URL=file:main.db\n')
    expect(ossia('doctor').out).toMatch(/✗ Database tables\n.*OSSIA_DATABASE_URL/)
    expect(ossia('doctor', '--database', 'file:main.db').out).toContain('✓ Database tables')
  })

  it('creates the user, and then the tables, on a real server', () => {
    const name = 'ossia_cli_test'
    const clean = () =>
      execFileSync(
        'node',
        [
          '-e',
          `
        const pool = new (require('pg').Pool)({ connectionString: '${PG}' })
        pool.query('drop schema if exists ${name} cascade; drop role if exists ${name}').then(() => pool.end())
      `,
        ],
        { cwd: REPO },
      )
    clean()
    try {
      write('ossia.json', '{}')
      write('.env', `DATABASE_URL=${PG}\n`)
      const { url } = JSON.parse(ossia('database', '--apply', '--name', name, '--json').out)
      write('.env.local', `OSSIA_DATABASE_URL=${url}\n`)
      expect(ossia('doctor').out).toContain('✓ Database tables')
      expect(ossia('report').out).toBe('No results yet.\n')
      expect(ossia('database', '--apply', '--name', name).err).toContain('already exists')
    } finally {
      clean()
    }
  })
})

describe('report --url', () => {
  const TOKEN = 'a-long-enough-secret'
  // The command runs in its own process, so the site has to as well.
  const report = (path: string, env: Record<string, string> = { OSSIA_TOKEN: TOKEN }) => {
    const site = `
      const reports = ${JSON.stringify([buildReport(run, [], 0.95, DAY)])}
      require('http').createServer((request, response) => {
        const { pathname, search } = new URL(request.url, 'http://x')
        if (pathname === '/moved/api/ossia') return response.writeHead(308, { location: 'https://www.example.com/' }).end()
        if (pathname !== '/shop/api/ossia') return response.writeHead(404).end()
        if (request.headers.authorization !== 'Bearer ${TOKEN}') return response.writeHead(401).end()
        response.end(JSON.stringify(search.includes('test=nope') ? [] : reports))
      }).listen(0, function () {
        const args = ${JSON.stringify([join(REPO, 'src/cli/main.ts'), 'report'])}
        const [id, path] = ${JSON.stringify(path.includes(' ') ? path.split(' ') : ['', path])}
        if (id) args.push(id)
        args.push('--url', 'http://localhost:' + this.address().port + path)
        const child = require('child_process').spawn(process.execPath, args, { stdio: 'inherit' })
        child.on('exit', (code) => process.exit(code))
      })`
    const { status, stdout, stderr } = spawnSync('node', ['-e', site], {
      cwd: root,
      encoding: 'utf8',
      env: { ...process.env, NO_COLOR: '1', ...env },
    })
    return { status, out: stripVTControlCharacters(stdout), err: stderr }
  }
  const run = {
    id: 'hero',
    version: 1,
    goal: 'signup',
    unit: 'visitor' as const,
    days: 28,
    window: 7,
    startedAt: 0,
    stoppedAt: null,
  }

  it('shows results without a project or a database', () => {
    expect(report('hero /shop/')).toMatchObject({ status: 0, out: expect.stringContaining('hero v1') })
  })

  it.each([
    ['nope /shop', {}, 'nope has no results yet'],
    ['/shop', { OSSIA_TOKEN: 'a-long-but-wrong-one' }, 'did not accept OSSIA_TOKEN'],
    ['/shop', { OSSIA_TOKEN: 'short' }, 'at least 16 characters'],
    ['/shop', { OSSIA_TOKEN: '' }, 'OSSIA_TOKEN is not set'],
    ['/moved', {}, 'redirects to https://www.example.com'],
    ['/other', {}, 'did not send results (status 404)'],
  ])('explains what is wrong with %s %o', (path, env, message) => {
    expect(report(path, { OSSIA_TOKEN: TOKEN, ...env })).toMatchObject({
      status: 1,
      err: expect.stringContaining(message),
    })
  })

  it('does not send the token without encryption', () => {
    write('.env', 'OSSIA_TOKEN=secret\n')
    expect(ossia('report', '--url', 'http://example.com').err).toContain('without encryption')
  })
})
