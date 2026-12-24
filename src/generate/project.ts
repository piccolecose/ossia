import { existsSync, readdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { basename, dirname, join, relative, sep } from 'node:path'
import { type Config, type Project, parseConfig, type Test, type TestConfig } from '../core/config.ts'
import { Problem } from './problem.ts'
import { renderWrapper, sameCode, wrapperState } from './wrapper.ts'

const CONFIG = 'ossia.json'
const COMPONENT = /\.[jt]sx$/
const IGNORED = new Set(['node_modules', 'dist', 'build', 'out', 'coverage'])

/** Find the folder holding `ossia.json`, looking upwards from `cwd`. */
export function findRoot(cwd: string): string {
  for (let folder = cwd; ; folder = dirname(folder)) {
    if (existsSync(join(folder, CONFIG))) return folder
    if (folder === dirname(folder)) throw new Problem(`No ${CONFIG} found`, 'Run `npx ossia init`.')
  }
}

export function readConfig(root: string): Config {
  const text = readFileSync(join(root, CONFIG), 'utf8')
  try {
    return JSON.parse(text) as Config
  } catch (error) {
    throw new Problem(
      `${CONFIG} is not valid JSON: ${(error as Error).message}`,
      `Fix the syntax in ${CONFIG}.`,
    )
  }
}

export function writeConfig(root: string, config: Config) {
  writeAtomic(join(root, CONFIG), `${JSON.stringify(config, null, 2)}\n`)
}

export function readProject(root: string): Project {
  try {
    return parseConfig(readConfig(root))
  } catch (error) {
    if (error instanceof Problem) throw error
    throw new Problem((error as Error).message, `Edit ${CONFIG}.`)
  }
}

/** Where a test's variants live: `Card.tsx` becomes `Card_A.tsx` and `Card_B.tsx`. */
export function variantPaths(file: string, [a, b]: [string, string]): { A: string; B: string } {
  return { A: file.replace(COMPONENT, (ext) => a + ext), B: file.replace(COMPONENT, (ext) => b + ext) }
}

export interface Outcome {
  /** Files that were out of date, relative to the root. */
  changed: string[]
  problems: Problem[]
}

/**
 * Bring every wrapper up to date, adding tests for variants that were made by hand.
 * `Card_B.tsx` beside an ordinary `Card.tsx` is enough: the original becomes `Card_A.tsx`.
 * With `write: false`, only report what would change.
 */
export function generate(root: string, options: { write: boolean; force?: boolean }): Outcome {
  const outcome: Outcome = { changed: [], problems: [] }
  const config = readConfig(root)
  const known = readProject(root)

  const added = findPairs(root, known.suffixes).filter(
    (file) => !known.tests.some((test) => test.file === file),
  )
  if (added.length > 0) {
    for (const file of added) addTest(config, newId(file, config), { file })
    outcome.changed.push(CONFIG)
    if (options.write) writeConfig(root, config)
  }

  startFromOriginals(root, config, known, outcome, options.write)

  const { tests, suffixes } = parseConfig(config)
  for (const test of tests) {
    if (outcome.changed.includes(test.file)) continue
    try {
      const wrapper = buildWrapper(root, test, suffixes)
      const current = read(root, test.file)
      if (current !== undefined && sameCode(current, wrapper)) continue
      if (current !== undefined && !options.force) checkReplaceable(test.file, current)
      outcome.changed.push(test.file)
      if (options.write) writeAtomic(join(root, test.file), wrapper)
    } catch (error) {
      outcome.problems.push(toProblem(error, test.file))
    }
  }
  return outcome
}

/** Start a test for each variant B whose original has not been split yet. */
function startFromOriginals(
  root: string,
  config: Config,
  { tests, suffixes }: Project,
  outcome: Outcome,
  write: boolean,
) {
  for (const file of findLoneVariants(root, suffixes)) {
    if (tests.some((test) => test.file === file)) continue
    const paths = variantPaths(file, suffixes)
    const [original, b] = [read(root, file) ?? '', read(root, paths.B) ?? '']
    if (wrapperState(original) !== 'foreign') continue
    try {
      const id = newId(file, config)
      const next = structuredClone(config)
      addTest(next, id, { file })
      const test = parseConfig(next).tests.find((each) => each.id === id) as Test
      const wrapper = renderWrapper(test, { path: paths.A, source: original }, { path: paths.B, source: b })
      config.tests = next.tests
      if (!outcome.changed.includes(CONFIG)) outcome.changed.push(CONFIG)
      outcome.changed.push(paths.A, file)
      if (!write) continue
      // In this order, the page always has a working component to import.
      writeAtomic(join(root, paths.A), original)
      writeAtomic(join(root, file), wrapper)
      writeConfig(root, config)
    } catch (error) {
      outcome.problems.push(toProblem(error, file))
    }
  }
}

function buildWrapper(root: string, test: Test, suffixes: [string, string]): string {
  const paths = variantPaths(test.file, suffixes)
  const load = (path: string) => {
    const source = read(root, path)
    if (source !== undefined) return { path, source }
    throw new Problem(
      `${path} is missing, but ${test.id} is still a test`,
      `Restore the file, or keep one variant with \`npx ossia promote ${test.id} A\`.`,
    )
  }
  return renderWrapper(test, load(paths.A), load(paths.B))
}

function checkReplaceable(file: string, content: string) {
  const state = wrapperState(content)
  if (state === 'clean') return
  const force = `Then run \`npx ossia generate --force\`.`
  if (state === 'conflict') {
    throw new Problem(
      `${file} has a merge conflict`,
      `Someone changed the original while it was being tested. Copy their change into both variants. ${force}`,
    )
  }
  if (state === 'edited') {
    throw new Problem(`${file} was edited by hand`, `Move the change into the variants. ${force}`)
  }
  throw new Problem(
    `${file} would be overwritten`,
    'Move or delete it. ossia needs that name for the file that picks a variant.',
  )
}

function toProblem(error: unknown, file: string): Problem {
  if (error instanceof Problem) return error
  return new Problem(
    `Could not read the variants of ${file}: ${(error as Error).message}`,
    'Fix the syntax error.',
  )
}

/** Original paths of every `_A`/`_B` pair in the project. */
function findPairs(root: string, suffixes: [string, string]): string[] {
  const files = new Set(listComponents(root))
  return [...files].flatMap((path) => {
    const file = path.replace(COMPONENT, '')
    if (!file.endsWith(suffixes[0])) return []
    const original = file.slice(0, -suffixes[0].length) + (COMPONENT.exec(path)?.[0] ?? '')
    return basename(original).startsWith('.') || !files.has(variantPaths(original, suffixes).B)
      ? []
      : [original]
  })
}

/** Original paths of every variant B that has no variant A. */
function findLoneVariants(root: string, [a, b]: [string, string]): string[] {
  const files = new Set(listComponents(root))
  return [...files].flatMap((path) => {
    const name = path.replace(COMPONENT, '')
    if (!name.endsWith(b)) return []
    const original = name.slice(0, -b.length) + (COMPONENT.exec(path)?.[0] ?? '')
    return files.has(original) && !files.has(variantPaths(original, [a, b]).A) ? [original] : []
  })
}

const listComponents = (root: string) => listFiles(root, COMPONENT)

/** Files in the project, relative to the root, with forward slashes. */
export function listFiles(root: string, pattern: RegExp): string[] {
  return listFolders(root).flatMap((folder) =>
    readdirSync(folder, { withFileTypes: true })
      .filter((entry) => entry.isFile() && pattern.test(entry.name))
      .map((entry) => toPosix(relative(root, join(folder, entry.name))))
      .toSorted(),
  )
}

/** The root and every folder below it that could hold source code. Links are not followed. */
export function listFolders(folder: string): string[] {
  const inside = readdirSync(folder, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && !IGNORED.has(entry.name) && !entry.name.startsWith('.'))
    .flatMap((entry) => listFolders(join(folder, entry.name)))
  return [folder, ...inside.toSorted()]
}

/** `src/PricingCard.tsx` becomes `pricing-card`, and `app/pricing/page.tsx` becomes `pricing-page`. */
export function newId(file: string, config: Config): string {
  const parts = file.replace(COMPONENT, '').split('/')
  const name = parts.pop() ?? ''
  const folder = parts.findLast((part) => !/^[([@]/.test(part) && part !== 'app' && part !== 'src')
  const generic = name === 'page' || name === 'index'
  const id = kebab(generic ? `${folder ?? 'home'}-page` : name)
  if (!config.tests?.[id]) return id
  const longer = kebab(`${folder ?? 'app'}-${id}`)
  if (!config.tests[longer]) return longer
  throw new Problem(`There is already a test called ${longer}`, 'Choose another ID with `--id`.')
}

/** Add a test, moving on to the next version if one with this name has finished. */
export function addTest(config: Config, id: string, test: TestConfig) {
  const last = config.finished?.[id]?.version
  config.tests = { ...config.tests, [id]: last ? { ...test, version: last + 1 } : test }
}

const kebab = (text: string) =>
  text
    .replaceAll(/([a-z0-9])([A-Z])/g, '$1-$2')
    .replaceAll(/[^A-Za-z0-9]+/g, '-')
    .replaceAll(/^-|-$/g, '')
    .toLowerCase()

export const toPosix = (path: string) => path.split(sep).join('/')

export function read(root: string, file: string): string | undefined {
  const path = join(root, file)
  return existsSync(path) ? readFileSync(path, 'utf8') : undefined
}

/** Write beside the target, then rename, so nothing ever reads half a file. */
export function writeAtomic(path: string, content: string) {
  const draft = `${path}.ossia-tmp`
  writeFileSync(draft, content)
  renameSync(draft, path)
}
