import { existsSync, mkdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { Problem } from '../generate/problem.ts'
import { read, writeAtomic } from '../generate/project.ts'
import type { Dialect } from '../server/database.ts'
import { findProxyProblem, MATCHER, reaches, wrapProxy } from './proxy.ts'
import { drizzleSchema, prismaSchema, sqlFile } from './schema.ts'
import {
  drizzleSchemaPath,
  importPath,
  type Orm,
  prismaFile,
  readSetup,
  type Setup,
  wrapNextConfig,
} from './setup.ts'

export interface Plan {
  files: { path: string; action: 'create' | 'edit'; content: string }[]
  /** Changes that are not safe to make automatically. */
  manual: { title: string; code: string }[]
  next: string[]
}

/** Work out what to add to a project, without changing anything. */
export function planInit(
  root: string,
  choice: { orm?: Orm; dialect?: Dialect; ownUser?: boolean } = {},
): Plan {
  const found = readSetup(root)
  const setup = { ...found, orm: choice.orm ?? found.orm, dialect: choice.dialect ?? found.dialect }
  if (!setup.hasApp) throw new Problem('No App Router folder found', 'Run this where `app` or `src/app` is.')
  if (setup.nextVersion && Number.parseInt(setup.nextVersion, 10) < 16) {
    throw new Problem(
      `ossia needs Next.js 16, and this is ${setup.nextVersion}`,
      'Run `npx @next/codemod upgrade`.',
    )
  }

  const plan: Plan = { files: [], manual: [], next: [] }
  const create = (path: string, content: string) => {
    if (!existsSync(join(root, path))) plan.files.push({ path, action: 'create', content })
  }
  const server = serverPath(setup)
  if (choice.ownUser && setup.dialect === 'sqlite') {
    throw new Problem('SQLite has no users', 'Run `npx ossia init` without `--own-user`.')
  }
  const hasOwn = read(root, server)?.includes('ownDatabase') ?? false
  const own = hasOwn || choice.ownUser === true

  create(
    'ossia.json',
    `${JSON.stringify({ $schema: './node_modules/ossia/schema.json', goals: {}, tests: {} }, null, 2)}\n`,
  )
  if (!setup.server) {
    const code = own ? planOwnDatabase(plan, setup) : planSharedDatabase(plan, setup, server)
    create(server, serverFile(setup, code))
  } else if (own && !hasOwn) {
    const code = serverFile(setup, planOwnDatabase(plan, setup))
    plan.manual.push({ title: `Change the database in ${server}, keeping your own settings`, code })
  }
  create(
    `${setup.base}app/api/ossia/route.${setup.ext}`,
    `import { ossia } from '${importPath(setup, `${setup.base}app/api/ossia/route.ts`, server)}'\n\nexport const GET = ossia.handler\nexport const POST = ossia.handler\n`,
  )
  planProxy(root, plan, setup, create)
  planNextConfig(root, plan, setup, create)
  planDashboard(root, plan, setup, create)
  if (!own) planSchema(root, plan, setup)
  plan.next.push('npx ossia doctor', 'npx ossia split <component> --goal <goal>')
  return plan
}

export function applyPlan(root: string, plan: Plan) {
  for (const { path, content } of plan.files) {
    mkdirSync(dirname(join(root, path)), { recursive: true })
    writeAtomic(join(root, path), content)
  }
}

type Create = (path: string, content: string) => void

/** ossia's own connection: a separate user that can only use the ossia schema. */
function planOwnDatabase(plan: Plan, { dialect, dependencies, ext }: Setup): ServerCode {
  const has = (name: string) => dependencies.includes(name)
  const driver = dialect === 'mysql' ? 'mysql2' : has('pg') ? 'pg' : 'postgres'
  if (!has(driver)) plan.next.push(`npm install ${driver}`)
  if (driver === 'pg' && ext === 'ts' && !has('@types/pg')) plan.next.push('npm install -D @types/pg')
  plan.next.push('npx ossia database --apply')

  const { imports, client } = {
    pg: {
      imports: [`import { fromPg } from 'ossia/pg'`, `import { Pool } from 'pg'`],
      client: 'fromPg(new Pool({ connectionString: url, max: 3 }))',
    },
    postgres: {
      imports: [`import { fromPg } from 'ossia/pg'`, `import postgres from 'postgres'`],
      client: 'fromPg(postgres(url, { max: 3 }))',
    },
    mysql2: {
      imports: [`import { createPool } from 'mysql2/promise'`, `import { fromMysql } from 'ossia/mysql'`],
      client: 'fromMysql(createPool({ uri: url, connectionLimit: 3 }))',
    },
  }[driver]
  return {
    imports: [...imports, `import { createOssia, ownDatabase } from 'ossia/server'`],
    database: `ownDatabase((url) => ${client})`,
  }
}

/** The project's own client, with ossia's tables among its own. */
function planSharedDatabase(plan: Plan, setup: Setup, server: string): ServerCode {
  const adapters = {
    drizzle: {
      name: 'fromDrizzle',
      from: 'ossia/drizzle',
      client: 'db',
      call: (db: string) => `fromDrizzle(${db})`,
    },
    prisma: {
      name: 'fromPrisma',
      from: 'ossia/prisma',
      client: 'prisma',
      call: (db: string) => `fromPrisma(${db}, '${setup.dialect}')`,
    },
    none: {
      postgres: { name: 'fromPg', from: 'ossia/pg', client: 'pool', call: (db: string) => `fromPg(${db})` },
      mysql: {
        name: 'fromMysql',
        from: 'ossia/mysql',
        client: 'pool',
        call: (db: string) => `fromMysql(${db})`,
      },
      sqlite: {
        name: 'fromSqlite',
        from: 'ossia/sqlite',
        client: 'db',
        call: (db: string) => `fromSqlite(${db})`,
      },
    }[setup.dialect],
  }
  const adapter = adapters[setup.orm]
  const client = setup.client ?? { file: `${setup.base}db.${setup.ext}`, name: adapter.client }
  if (!setup.client) {
    plan.manual.push({
      title: `Point ${server} at your database client`,
      code: `import { ${client.name} } from '${importPath(setup, server, client.file)}'`,
    })
  }
  return {
    imports: [
      `import { ${adapter.name} } from '${adapter.from}'`,
      `import { createOssia } from 'ossia/server'`,
      `import { ${client.name} } from '${importPath(setup, server, client.file)}'`,
    ],
    database: adapter.call(client.name),
  }
}

const serverPath = (setup: Setup) => setup.server ?? `${setup.base}ossia.server.${setup.ext}`

interface ServerCode {
  imports: string[]
  database: string
}

function serverFile(setup: Setup, { imports, database }: ServerCode): string {
  return `${imports.join('\n')}
import config from '${importPath(setup, serverPath(setup), 'ossia.json')}'

export const ossia = createOssia({
  config,
  database: ${database},
  // Who may see results at /ossia. Without this, they only show in development.
  // authorize: async () => (await getUser())?.role === 'admin',
})

export const { track } = ossia
`
}

/** A page that shows results, unless the project already has one. */
function planDashboard(root: string, plan: Plan, setup: Setup, create: Create) {
  if (setup.dashboard) return
  const path = `${setup.base}app/ossia/page.${setup.ext === 'ts' ? 'tsx' : 'jsx'}`
  const content = `import { Dashboard } from 'ossia/dashboard'
import { ossia } from '${importPath(setup, path, serverPath(setup))}'

export const metadata = { title: 'Test results', robots: { index: false } }

export default function Page() {
  return <Dashboard ossia={ossia} />
}
`
  const layout = ['tsx', 'jsx', 'js'].some((ext) => existsSync(join(root, setup.base, `app/layout.${ext}`)))
  if (layout) create(path, content)
  else plan.manual.push({ title: 'Add a page for results, under one of your root layouts', code: content })
}

function planProxy(root: string, plan: Plan, setup: Setup, create: Create) {
  const path = `${setup.base}proxy.${setup.ext}`
  const config = `import ossia from '${importPath(setup, path, 'ossia.json')}'`
  if (setup.middleware) {
    plan.manual.push({
      title: `Rename ${setup.middleware}, because ossia needs proxy.ts. Then run init again`,
      code: 'npx @next/codemod@latest middleware-to-proxy .',
    })
    return
  }
  if (!setup.proxy) {
    create(
      path,
      `import { ossiaProxy } from 'ossia/proxy'
${config}

export default ossiaProxy(ossia)

// Pages and API routes, but not static files. "/" is listed for sites with a basePath.
export const config = { matcher: ${MATCHER} }
`,
    )
    return
  }
  const current = read(root, setup.proxy) ?? ''
  if (!findProxyProblem(current)) return
  const wrapped = current.includes('ossiaProxy')
    ? undefined
    : wrapProxy(current, importPath(setup, setup.proxy, 'ossia.json'))
  if (wrapped) {
    plan.files.push({ path: setup.proxy, action: 'edit', content: wrapped })
    if (findProxyProblem(wrapped) || !reaches(wrapped, '/')) {
      plan.manual.push({
        title: `Change the matcher in ${setup.proxy}`,
        code: `// It has to include every page with a test, and /api/ossia. Your function
// still runs on every path it matches, so keep its own path checks.
export const config = { matcher: ${MATCHER} }`,
      })
    }
    return
  }
  plan.manual.push({
    title: `Wrap the function in ${setup.proxy}`,
    code: `import { ossiaProxy } from 'ossia/proxy'
${config}

// Rename your function and remove its "export", so that Next.js runs this one.
// Tests that call proxy(request) keep working.
export const proxy = ossiaProxy(ossia, { proxy: yourProxy })

// It has to include every page with a test, and /api/ossia. Your function
// still runs on every path it matches, so keep its own path checks.
export const config = { matcher: ${MATCHER} }`,
  })
}

function planNextConfig(root: string, plan: Plan, setup: Setup, create: Create) {
  if (!setup.nextConfig) {
    create(
      setup.ext === 'ts' ? 'next.config.ts' : 'next.config.mjs',
      `import { withOssia } from 'ossia/next'\n\nexport default withOssia()\n`,
    )
    return
  }
  const source = read(root, setup.nextConfig) ?? ''
  if (source.includes('withOssia')) return
  const content = wrapNextConfig(source)
  if (content) plan.files.push({ path: setup.nextConfig, action: 'edit', content })
  else {
    plan.manual.push({
      title: `Wrap the config in ${setup.nextConfig}`,
      code: `import { withOssia } from 'ossia/next'\n\nexport default withOssia(yourConfig)`,
    })
  }
}

function planSchema(root: string, plan: Plan, setup: Setup) {
  const { orm, dialect } = setup
  if (orm === 'drizzle') planDrizzle(root, plan, setup)
  else if (orm === 'prisma') planPrisma(root, plan, dialect)
  else if (!existsSync(join(root, 'ossia.sql'))) {
    plan.files.push({
      path: 'ossia.sql',
      action: 'create',
      content: sqlFile(dialect),
    })
    plan.next.push('Run ossia.sql against your database, or copy it into a migration')
  }
}

function planDrizzle(root: string, plan: Plan, { dialect, base, ext }: Setup) {
  const schema = drizzleSchemaPath(root)
  const isFile = schema !== undefined && /\.[cm]?[jt]s$/.test(schema) && !schema.includes('*')
  const isFolder = schema !== undefined && !isFile && !schema.includes('*')
  const folder = isFolder ? schema : isFile ? dirname(schema) : `${base}db`
  const path = join(folder, `ossia.${ext}`).replaceAll('\\', '/')
  if (!existsSync(join(root, path))) {
    plan.files.push({ path, action: 'create', content: drizzleSchema(dialect) })
  }
  const current = isFile ? read(root, schema) : undefined
  if (isFile && current !== undefined && !/['"]\.\/ossia(\.\w+)?['"]/.test(current)) {
    const content = `${current.trimEnd()}\n\nexport * from './ossia'\n`
    plan.files.push({ path: schema, action: 'edit', content })
  }
  if (!isFile && !isFolder) {
    plan.manual.push({
      title: `Make sure the schema in drizzle.config includes ${path}`,
      code: `schema: [${schema ? `'./${schema}', ` : ''}'./${path}']`,
    })
  }
  plan.next.push('npx drizzle-kit generate && npx drizzle-kit migrate')
}

function planPrisma(root: string, plan: Plan, dialect: Dialect) {
  const main = prismaFile(root)
  const models = prismaSchema(dialect)
  if (!main) {
    plan.manual.push({ title: 'Add these models to your Prisma schema', code: models })
  } else if (!read(root, main)?.includes('ossia_tests')) {
    const content = `${read(root, main)?.trimEnd()}\n\n${models}`
    plan.files.push({ path: main, action: 'edit', content })
  }
  plan.next.push('npx prisma migrate dev --name add_ossia && npx prisma generate')
}
