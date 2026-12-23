/** The shape of `ossia.json`. */
export interface Config {
  goals?: Record<string, string>
  tests?: Record<string, TestConfig>
  /** Written by `ossia promote`, so that testing the same component again starts a new version. */
  finished?: Record<string, { version: number; kept: string }>
  /** Goal for tests that do not name one. Defaults to the built-in `engaged`. */
  goal?: string
  /** Odds needed before a finished test suggests a variant. Defaults to 0.95. */
  confidence?: number
  /** File suffixes for the two variants. Defaults to `["_A", "_B"]`. */
  suffixes?: string[]
}

export interface TestConfig {
  file: string
  goal?: string
  version?: number
  unit?: string
  days?: number
  window?: number
}

export type Unit = 'visitor' | 'account'
export type Variant = 'A' | 'B'

/** A test with every default filled in. */
export interface Test {
  id: string
  file: string
  goal: string
  version: number
  unit: Unit
  /** Days the test takes on new people. */
  days: number
  /** Days each person has to reach the goal. */
  window: number
}

export interface Project {
  goals: Map<string, 'server' | 'browser'>
  tests: Test[]
  finished: Map<string, { version: number; kept: Variant }>
  confidence: number
  suffixes: [string, string]
}

/** Recorded by the browser when someone goes on to another page. */
export const ENGAGED = 'engaged'

const NAME = /^[a-z0-9][a-z0-9._-]{0,63}$/

export const NAME_RULE = 'lowercase letters, numbers, ".", "_" or "-"'
export const isName = (text: string) => NAME.test(text)

/** Turn `ossia.json` into a complete project, or throw naming the bad value. */
export function parseConfig(config: Config): Project {
  const goals = new Map<string, 'server' | 'browser'>([[ENGAGED, 'browser']])
  for (const [name, source] of Object.entries(config.goals ?? {})) {
    if (!isName(name)) fail(`goals: "${name}" must be ${NAME_RULE}`)
    if (source !== 'server' && source !== 'browser') fail(`goals.${name}: must be "server" or "browser"`)
    goals.set(name, source)
  }

  const confidence = config.confidence ?? 0.95
  if (!(confidence > 0.5 && confidence < 1)) fail('confidence: must be between 0.5 and 1')

  const [a = '_A', b = '_B', ...rest] = config.suffixes ?? []
  if (rest.length > 0 || a === b || !/^[\w.-]+$/.test(a) || !/^[\w.-]+$/.test(b)) {
    fail('suffixes: must be two different suffixes, such as ["_A", "_B"]')
  }

  const files = new Set<string>()
  const tests = Object.entries(config.tests ?? {}).map(([id, test]) => {
    const at = `tests.${id}`
    if (!isName(id)) fail(`${at}: IDs must be ${NAME_RULE}`)
    if (typeof test.file !== 'string') fail(`${at}.file: is required`)
    if (files.has(test.file)) fail(`${at}.file: ${test.file} already belongs to another test`)
    files.add(test.file)

    const goal = test.goal ?? config.goal ?? ENGAGED
    if (!goals.has(goal)) fail(`${at}.goal: "${goal}" is not declared in goals`)
    const unit = test.unit ?? 'visitor'
    if (unit !== 'visitor' && unit !== 'account') fail(`${at}.unit: must be "visitor" or "account"`)
    return {
      id,
      file: test.file,
      goal,
      unit,
      version: whole(`${at}.version`, test.version ?? 1, 10_000),
      days: whole(`${at}.days`, test.days ?? 28, 365),
      window: whole(`${at}.window`, test.window ?? 7, 90),
    } satisfies Test
  })
  const finished: Project['finished'] = new Map()
  for (const [id, { version, kept }] of Object.entries(config.finished ?? {})) {
    if (kept !== 'A' && kept !== 'B') fail(`finished.${id}.kept: must be "A" or "B"`)
    finished.set(id, { version: whole(`finished.${id}.version`, version, 10_000), kept })
  }
  return { goals, tests, finished, confidence, suffixes: [a, b] }
}

function whole(name: string, value: number, max: number): number {
  if (!Number.isInteger(value) || value < 1 || value > max)
    fail(`${name}: must be a whole number from 1 to ${max}`)
  return value
}

function fail(message: string): never {
  throw new Error(`ossia.json: ${message}`)
}
