import { existsSync, readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join, relative } from 'node:path'
import { parseSource } from '../generate/exports.ts'
import { listFiles, read, toPosix } from '../generate/project.ts'
import type { Dialect } from '../server/database.ts'

export type Orm = 'drizzle' | 'prisma' | 'none'

/** What `init` and `doctor` need to know about a project. */
export interface Setup {
  /** `src/` or empty. */
  base: string
  /** Extension for new files. */
  ext: 'ts' | 'js'
  hasApp: boolean
  nextVersion?: string
  orm: Orm
  /** Names of installed packages. */
  dependencies: string[]
  dialect: Dialect
  /** Existing files, by the job they do. */
  nextConfig?: string
  proxy?: string
  /** The old name for proxy.ts, which runs where ossia cannot. */
  middleware?: string
  server?: string
  route?: string
  dashboard?: string
  /** Where the project creates its database client. */
  client?: { file: string; name: string }
  /** What `@/` points at, such as `src/`. */
  alias?: string
  /** How people sign in, when ossia knows how to read a verified email from it. */
  auth?: { kind: 'better-auth'; file: string; name: string } | { kind: 'clerk' }
}

export function readSetup(root: string): Setup {
  const base = existsSync(join(root, 'src/app')) ? 'src/' : ''
  const typed = existsSync(join(root, 'tsconfig.json'))
  const sources = listFiles(root, /\.[mc]?[jt]sx?$/)
  const first = (...files: string[]) => files.find((file) => existsSync(join(root, file)))
  const dependencies = readDependencies(root)
  const orm = 'drizzle-orm' in dependencies ? 'drizzle' : '@prisma/client' in dependencies ? 'prisma' : 'none'
  const containing = (pattern: RegExp) =>
    sources.find((file) => pattern.test(readFileSync(join(root, file), 'utf8')))

  return {
    base,
    ext: typed ? 'ts' : 'js',
    hasApp: existsSync(join(root, base, 'app')),
    nextVersion: readVersion(root, 'next'),
    orm,
    dependencies: Object.keys(dependencies),
    dialect: readDialect(root, orm, dependencies),
    nextConfig: first('next.config.ts', 'next.config.mts', 'next.config.mjs', 'next.config.js'),
    proxy: first(`${base}proxy.ts`, `${base}proxy.js`),
    middleware: first(`${base}middleware.ts`, `${base}middleware.js`),
    server: containing(/\bcreateOssia\s*\(/),
    route: first(`${base}app/api/ossia/route.ts`, `${base}app/api/ossia/route.js`),
    dashboard: containing(/['"]@piccolecose\/ossia\/dashboard['"]/),
    client: findClient(root, sources, orm),
    auth: findAuth(root, sources, dependencies),
    alias: /"@\/\*"\s*:\s*\[\s*"(?:\.\/)?([^"*]*)\*"/.exec(
      read(root, typed ? 'tsconfig.json' : 'jsconfig.json') ?? '',
    )?.[1],
  }
}

function readDependencies(root: string): Record<string, string> {
  const { dependencies, devDependencies } = JSON.parse(read(root, 'package.json') ?? '{}') as Record<
    string,
    Record<string, string> | undefined
  >
  return { ...devDependencies, ...dependencies }
}

function readVersion(root: string, name: string): string | undefined {
  try {
    const path = createRequire(join(root, 'package.json')).resolve(`${name}/package.json`)
    return (JSON.parse(readFileSync(path, 'utf8')) as { version?: string }).version
  } catch {
    return undefined
  }
}

function readDialect(root: string, orm: Orm, dependencies: Record<string, string>): Dialect {
  const file =
    orm === 'drizzle'
      ? listFiles(root, /^drizzle\.config\.[jt]s$/)[0]
      : orm === 'prisma'
        ? prismaFile(root)
        : undefined
  const named = /(?:dialect|provider)\s*[:=]\s*['"](postgres|mysql|sqlite|turso)/.exec(
    ((file && read(root, file)) ?? '').replaceAll(/generator[^}]*}/g, ''),
  )?.[1]
  if (named) return named === 'turso' ? 'sqlite' : (named as Dialect)
  if ('mysql2' in dependencies) return 'mysql'
  return 'better-sqlite3' in dependencies ? 'sqlite' : 'postgres'
}

/** The main Prisma schema file. */
export const prismaFile = (root: string) =>
  listFiles(root, /\.prisma$/).find((file) => /datasource\s+\w+\s*{/.test(read(root, file) ?? ''))

/** The file or folder that Drizzle Kit reads tables from, as written in its config. */
export function drizzleSchemaPath(root: string): string | undefined {
  const [config] = listFiles(root, /^drizzle\.config\.[jt]s$/)
  const path = config && /schema\s*:\s*\[?\s*['"]([^'"]+)['"]/.exec(read(root, config) ?? '')?.[1]
  return path?.replace(/^\.\//, '')
}

function findClient(root: string, sources: string[], orm: Orm): Setup['client'] {
  const pattern = {
    drizzle: /export\s+const\s+(\w+)[^=\n]*=[^;\n]*\bdrizzle\s*[(<]/,
    prisma: /export\s+const\s+(\w+)[^=\n]*=(?:(?!\bexport\b)[^;])*?new\s+PrismaClient\b/,
    none: /export\s+const\s+(\w+)[^=\n]*=[^;\n]*(?:new\s+(?:\w+\.)?(?:Pool|DatabaseSync|Database)|\b(?:postgres|createPool))\s*[(<]/,
  }[orm]
  for (const file of sources) {
    const name = pattern.exec(readFileSync(join(root, file), 'utf8'))?.[1]
    if (name) return { file, name }
  }
  return undefined
}

function findAuth(root: string, sources: string[], dependencies: Record<string, string>): Setup['auth'] {
  if ('@clerk/nextjs' in dependencies) return { kind: 'clerk' }
  if (!('better-auth' in dependencies)) return undefined
  for (const file of sources) {
    const name = /export\s+const\s+(\w+)\s*=\s*betterAuth\s*\(/.exec(
      readFileSync(join(root, file), 'utf8'),
    )?.[1]
    if (name) return { kind: 'better-auth', file, name }
  }
  return undefined
}

/** How one file should import another, using `@/` when the project has it. */
export function importPath(setup: Setup, from: string, to: string): string {
  const target = to.replace(/\.[jt]sx?$/, '').replace(/\/index$/, '')
  if (setup.alias !== undefined && target.startsWith(setup.alias))
    return `@/${target.slice(setup.alias.length)}`
  const path = toPosix(relative(dirname(from), target))
  return path.startsWith('.') ? path : `./${path}`
}

/** Wrap the default export of a Next.js config, or return undefined if it is not a simple one. */
export function wrapNextConfig(source: string): string | undefined {
  const { body } = parseSource(source).program
  const exported = body.find((node) => node.type === 'ExportDefaultDeclaration')?.declaration
  const usable = ['Identifier', 'ObjectExpression', 'CallExpression', 'ArrowFunctionExpression']
  if (!exported || !usable.includes(exported.type)) return undefined
  const [start, end] = [exported.start ?? 0, exported.end ?? 0]
  const wrapped = `${source.slice(0, start)}withOssia(${source.slice(start, end)})${source.slice(end)}`
  return `import { withOssia } from '@piccolecose/ossia/next'\n${wrapped}`
}
