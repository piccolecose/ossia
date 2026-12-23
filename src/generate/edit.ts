import { execFileSync, spawnSync } from 'node:child_process'
import { existsSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { basename, isAbsolute, join, relative, resolve } from 'node:path'
import { isName, NAME_RULE, type TestConfig, type Variant } from '../core/config.ts'
import { Problem } from './problem.ts'
import {
  addTest,
  generate,
  listComponents,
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
  if (source === undefined || !/\.[jt]sx$/.test(file)) {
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
    readProject(root)
    renameSync(join(root, file), join(root, paths.A))
    writeFileSync(join(root, paths.B), source)
    const [problem] = generate(root, { write: true }).problems
    if (problem) throw problem
  })
  return { id: testId, file, ...paths, newGoal }
}

export interface PromoteOptions {
  dryRun: boolean
  /** Whether to run the project's type checker, and undo everything if it fails. */
  check: boolean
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
  checkImports(root, files)

  const result = { id, variant, file: test.file, removed: files }
  if (options.dryRun) return result
  checkCommitted(root, files)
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

/** Variants are about to disappear, so nothing else may import them. */
function checkImports(root: string, files: string[]) {
  const names = files.map((file) => basename(file).replace(/\.[jt]sx$/, ''))
  const pattern = new RegExp(
    `['"/](${names.map((name) => name.replace(/[.[\]()+*?^$|{}\\]/g, '\\$&')).join('|')})(\\.[jt]sx?)?['"]`,
  )
  for (const file of listComponents(root)) {
    const source = readFileSync(join(root, file), 'utf8')
    if (files.includes(file) || wrapperState(source) !== 'foreign') continue
    const match = pattern.exec(source)
    if (match) throw new Problem(`${file} imports ${match[1]} directly`, 'Import the original name instead.')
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
    return
  }
  if (status.trim()) {
    throw new Problem(
      'The variants have changes that are not committed',
      'Commit them first, so you can go back.',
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
