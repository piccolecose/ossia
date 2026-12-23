import { Problem } from '../generate/problem.ts'
import { generate, read } from '../generate/project.ts'
import { tableNames } from '../server/tables.ts'
import { type Connection, connect, loadEnv } from './database.ts'
import { findProxyProblem } from './proxy.ts'
import { readSetup, type Setup } from './setup.ts'

export interface Check {
  name: string
  ok: boolean
  /** What to do about it. */
  fix?: string
}

/** Check that everything ossia relies on is in place. */
export async function runDoctor(root: string, url?: string): Promise<Check[]> {
  const setup = readSetup(root)
  const contains = (file: string | undefined, text: string) =>
    (file && read(root, file)?.includes(text)) || false
  const check = (name: string, ok: boolean, fix: string): Check => (ok ? { name, ok } : { name, ok, fix })
  const major = Number.parseInt(setup.nextVersion ?? '0', 10)

  return [
    check('Next.js 16 or later', major >= 16, 'Run `npx @next/codemod upgrade`.'),
    checkFiles(root),
    check('Server file calls createOssia', setup.server !== undefined, 'Run `npx ossia init`.'),
    check('Events route', contains(setup.route, '.handler'), 'Run `npx ossia init`.'),
    checkProxy(root, setup),
    check('Next.js config uses withOssia', contains(setup.nextConfig, 'withOssia'), 'Run `npx ossia init`.'),
    await checkDatabase(root, contains(setup.server, 'ownDatabase'), url),
  ]
}

function checkProxy(root: string, { proxy, middleware }: Setup): Check {
  const name = 'proxy.ts runs ossiaProxy'
  const fix = middleware
    ? `Rename ${middleware} with \`npx @next/codemod@latest middleware-to-proxy .\`.`
    : findProxyProblem((proxy && read(root, proxy)) ?? '')
  return { name, ok: fix === undefined, fix }
}

function checkFiles(root: string): Check {
  const name = 'Tests and generated files'
  try {
    const { changed, problems } = generate(root, { write: false })
    const [problem] = problems
    if (problem) return { name, ok: false, fix: `${problem.message}. ${problem.fix}` }
    if (changed.length > 0) return { name, ok: false, fix: 'Run `npx ossia generate`.' }
    return { name, ok: true }
  } catch (error) {
    return { name, ok: false, fix: explain(error) }
  }
}

async function checkDatabase(root: string, own: boolean, url?: string): Promise<Check> {
  const name = 'Database tables'
  const noTables = own
    ? 'Set OSSIA_DATABASE_URL. `npx ossia database` creates one.'
    : 'Run your migrations to add the ossia tables.'
  loadEnv(root)
  if (own && !url && !process.env.OSSIA_DATABASE_URL) return { name, ok: false, fix: noTables }
  let connection: Connection | undefined
  try {
    connection = await connect(root, url)
    for (const table of tableNames) await connection.database.query(`select * from ${table} where 1 = 0`, [])
    return { name, ok: true }
  } catch (error) {
    const missing = /exist|no such table/i.test(String(error))
    return { name, ok: false, fix: missing ? noTables : explain(error) }
  } finally {
    await connection?.close()
  }
}

const explain = (error: unknown) =>
  error instanceof Problem ? `${error.message}. ${error.fix}` : (error as Error).message || String(error)
