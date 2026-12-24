import { execFileSync, spawnSync } from 'node:child_process'
import { existsSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { basename, isAbsolute, join, posix, relative, resolve } from 'node:path'
import { isName, NAME_RULE, type TestConfig, type Variant } from '../core/config.ts'
import { Problem } from './problem.ts'
import {
  addTest,
  generate,
  listFiles,
  newId,
  read,
  readConfig,
  readProject,
  toPosix,
  variantPaths,
  writeConfig,
} from './project.ts'
import { wrapperState } from './wrapper.ts'

export type SplitOptions = Omit<TestConfig, 'file' | 'version'> & { id?: string }

/** Turn one component into a test, and return its ID and files. */
export function split(root: string, path: string, { id, ...settings }: SplitOptions) {
  const file = toPosix(relative(root, resolve(path)))
  if (file.startsWith('..') || isAbsolute(file)) {
    throw new Problem(`${path} is outside ${root}`, 'Choose a component inside the project.')
  }
  const source = read(root, file)
  if (source === undefined) throw new Problem(`There is no file at ${file}`, 'Check the path.')
  if (!/\.[jt]sx$/.test(file)) {
    throw new Problem(`${file} is not a component file`, 'Pass a .tsx or .jsx file.')
  }
  if (wrapperState(source) !== 'foreign') {
    throw new Problem(
      `${file} is already being tested`,
      'Promote a variant first, or edit the existing ones.',
    )
  }

  for (const [option, value] of Object.entries({ id, goal: settings.goal })) {
    if (value !== undefined && !isName(value)) {
      throw new Problem(`--${option} cannot be "${value}"`, `Use ${NAME_RULE}.`)
    }
  }

  const config = readConfig(root)
  const { suffixes, goals } = readProject(root)
  const paths = variantPaths(file, suffixes)
  for (const variant of [paths.A, paths.B]) {
    if (existsSync(join(root, variant))) throw new Problem(`${variant} already exists`, 'Move or delete it.')
  }
  const testId = id ?? newId(file, config)
  if (config.tests?.[testId]) {
    throw new Problem(`There is already a test called ${testId}`, 'Choose another ID with `--id`.')
  }
  const { goal } = settings
  const newGoal =
    goal === undefined || goals.has(goal)
      ? undefined
      : { name: goal, source: source.includes(`data-goal="${goal}"`) ? 'browser' : 'server' }
  if (newGoal) config.goals = { ...config.goals, [newGoal.name]: newGoal.source }
  addTest(config, testId, { file, ...settings })

  transaction(root, ['ossia.json', file, paths.A, paths.B], () => {
    writeConfig(root, config)
    renameSync(join(root, file), join(root, paths.A))
    writeFileSync(join(root, paths.B), source)
    const [problem] = generate(root, { write: true }).problems
    if (problem) throw problem
  })
  return {
    id: testId,
    file,
    ...paths,
    newGoal,
    clientImporters: findClientImporters(root, file),
    pages: findPages(root, file),
  }
}

/** Client components that import `file`. Without <ossia.Provider> on the page, they always show variant A. */
const findClientImporters = (root: string, file: string) =>
  findImporters(root, file).filter((other) => /^\s*['"]use client['"]/.test(read(root, other) ?? ''))

/** Pages that show `file`, directly or not. They stop being built ahead of time while it is tested. */
function findPages(root: string, file: string): string[] {
  const seen = new Set([file])
  for (const each of seen) for (const importer of findImporters(root, each)) seen.add(importer)
  return [...seen]
    .filter((each) => /(^|\/)app\/(.*\/)?page\.[jt]sx?$/.test(each))
    .filter((each) => !/dynamic\s*=\s*['"]force-dynamic['"]/.test(read(root, each) ?? ''))
    .toSorted()
}

function findImporters(root: string, file: string): string[] {
  const target = withoutExtension(file)
  return listFiles(root, /\.[jt]sx?$/).filter((other) =>
    [...(read(root, other) ?? '').matchAll(/\bfrom\s+['"]([^'"]+)['"]/g)].some(([, specifier = '']) => {
      // ponytail: assumes an alias like @/ points at the root or src/. Read tsconfig paths if one points elsewhere.
      const path = specifier.startsWith('.')
        ? posix.join(posix.dirname(other), specifier)
        : specifier.replace(/^[@~#]\//, '')
      return [path, `src/${path}`].some((candidate) => withoutExtension(candidate) === target)
    }),
  )
}

const withoutExtension = (path: string) => path.replace(/\.[jt]sx?$/, '').replace(/\/index$/, '')

export interface PromoteOptions {
  dryRun: boolean
  /** Whether to run the project's type checker, and undo everything if it fails. */
  check: boolean
  /** Delete the variants even if Git could not bring them back. */
  force?: boolean
}

/** Replace a test with one of its variants. */
export function promote(root: string, id: string, variant: Variant, options: PromoteOptions) {
  const config = readConfig(root)
  const { tests, suffixes } = readProject(root)
  const test = tests.find((each) => each.id === id)
  if (!test) throw new Problem(`There is no test called ${id}`, 'Run `npx ossia list` to see them.')

  const paths = variantPaths(test.file, suffixes)
  const files = [paths.A, paths.B]
  const winner = read(root, paths[variant])
  if (winner === undefined) throw new Problem(`${paths[variant]} is missing`, 'Restore it, then try again.')
  const wrapper = read(root, test.file)
  if (wrapper !== undefined && wrapperState(wrapper) !== 'clean') {
    throw new Problem(`${test.file} was edited by hand`, 'Move the change into the variants, then try again.')
  }
  checkImports(root, paths[variant], paths[variant === 'A' ? 'B' : 'A'])

  const result = { id, variant, file: test.file, removed: files }
  if (options.dryRun) return result
  if (!options.force) checkCommitted(root, files)
  transaction(root, ['ossia.json', test.file, ...files], () => {
    writeFileSync(join(root, test.file), winner)
    for (const file of files) rmSync(join(root, file), { force: true })
    delete config.tests?.[id]
    config.finished = { ...config.finished, [id]: { version: test.version, kept: variant } }
    writeConfig(root, config)
    if (options.check) typeCheck(root)
  })
  return result
}

/** Variants are about to disappear, so nothing may import them, and the winner may not import the loser. */
function checkImports(root: string, winner: string, loser: string) {
  const imports = (source: string, files: string[]) => {
    const names = files.map((file) =>
      basename(file)
        .replace(/\.[jt]sx$/, '')
        .replaceAll(/[.[\]()+*?^$|{}\\]/g, '\\$&'),
    )
    return new RegExp(`['"/](${names.join('|')})(\\.[jt]sx?)?['"]`).exec(source)?.[1]
  }
  for (const file of listFiles(root, /\.[cm]?[jt]sx?$/)) {
    const source = readFileSync(join(root, file), 'utf8')
    if (file === loser || wrapperState(source) !== 'foreign') continue
    const name = imports(source, file === winner ? [loser] : [winner, loser])
    if (!name) continue
    const fix =
      file === winner ? 'Move what they share into its own file.' : 'Import the original name instead.'
    throw new Problem(`${file} imports ${name} directly`, fix)
  }
}

/** Refuse to delete work that Git could not bring back. */
function checkCommitted(root: string, files: string[]) {
  let status: string
  try {
    status = execFileSync('git', ['status', '--porcelain', '--', ...files], {
      cwd: root,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    })
  } catch {
    throw new Problem(
      'Git could not say whether the variants are committed',
      'Use a Git repository, or pass `--force` to delete them anyway.',
    )
  }
  if (status.trim()) {
    throw new Problem(
      'The variants have changes that are not committed',
      'Commit them first so that you can go back, or pass `--force`.',
    )
  }
}

function typeCheck(root: string) {
  const tsc = join(root, 'node_modules', '.bin', process.platform === 'win32' ? 'tsc.cmd' : 'tsc')
  if (!existsSync(tsc) || !existsSync(join(root, 'tsconfig.json'))) return
  const { status, stdout } = spawnSync(tsc, ['--noEmit'], {
    cwd: root,
    encoding: 'utf8',
    shell: process.platform === 'win32',
  })
  if (status === 0) return
  throw new Problem(
    `Type checking failed, so nothing was changed:\n${stdout.trim().split('\n').slice(0, 10).join('\n')}`,
    'Fix the errors, or pass `--no-check` if they are unrelated.',
  )
}

/** Run some file changes, putting every listed file back if any of them fails. */
function transaction(root: string, files: string[], change: () => void) {
  const before = files.map((file) => [join(root, file), read(root, file)] as const)
  try {
    change()
  } catch (error) {
    for (const [path, content] of before) {
      if (content === undefined) rmSync(path, { force: true })
      else writeFileSync(path, content)
    }
    throw error
  }
}
