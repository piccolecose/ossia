import { createInterface } from 'node:readline/promises'
import { type ParseArgsOptionsConfig, parseArgs } from 'node:util'
import pkg from '../../package.json' with { type: 'json' }
import { bold, count, dim, formatReport, list, percent, table } from '../core/format.ts'
import { closesAt, type Report } from '../core/report.ts'
import { detectable } from '../core/stats.ts'
import { promote, split } from '../generate/edit.ts'
import { Problem } from '../generate/problem.ts'
import { findRoot, generate, read, readProject, variantPaths } from '../generate/project.ts'
import { watchProject } from '../generate/watch.ts'
import { dialectOf } from '../server/own.ts'
import { readReports } from '../server/reports.ts'
import { createStore, type Store } from '../server/store.ts'
import { planAccount } from './account.ts'
import { connect, loadEnv, open } from './database.ts'
import { runDoctor } from './doctor.ts'
import { applyPlan, planInit } from './init.ts'
import { fetchReports } from './remote.ts'
import { drizzleSchema, prismaSchema, sqlFile } from './schema.ts'
import { readSetup } from './setup.ts'

interface Result {
  /** Printed with `--json`. */
  data: unknown
  text: string
  /** Exit with an error even though the command itself worked. */
  failed?: boolean
}

interface Input {
  args: string[]
  flags: Record<string, string | boolean | undefined>
}

interface Command {
  usage: string
  summary: string
  options?: Record<string, Option>
  run(input: Input): Promise<Result> | Result
}

interface Option {
  type: 'string' | 'boolean'
  help: string
}

const flag = (help: string): Option => ({ type: 'boolean', help })
const value = (help: string): Option => ({ type: 'string', help })
const database = value('Database address. Defaults to OSSIA_DATABASE_URL, then DATABASE_URL')

const commands: Record<string, Command> = {
  init: {
    usage: 'init',
    summary: 'Add ossia to this project',
    options: {
      yes: flag('Apply without asking'),
      'dry-run': flag('Show the changes only'),
      dialect: value('postgres, mysql or sqlite'),
      orm: value('drizzle, prisma or none'),
      'own-user': flag('Connect as a separate database user, for extra security'),
    },
    async run({ flags }) {
      const root = process.cwd()
      const plan = planInit(root, {
        ownUser: flags['own-user'] === true,
        orm: oneOf('orm', flags.orm, ['drizzle', 'prisma', 'none']),
        dialect: oneOf('dialect', flags.dialect, ['postgres', 'mysql', 'sqlite']),
      })
      const summary = plan.files.map(({ path, action }) => `  ${action}  ${path}`).join('\n')
      const changes =
        plan.files.length > 0 ? `${bold('Changes')}\n${summary}` : 'Every file is already in place.'
      const applied =
        plan.files.length > 0 && !flags['dry-run'] && (flags.yes === true || (await confirm(changes)))
      if (applied) applyPlan(root, plan)
      const text = [
        ...(applied || flags['dry-run'] || plan.files.length === 0 ? [changes] : ['Nothing was changed.']),
        ...plan.manual.map(({ title, code }) => `${bold(`Do this yourself: ${title}`)}\n${indent(code)}`),
        `${bold('Next')}\n${indent(plan.next.join('\n'))}`,
      ].join('\n\n')
      return { data: { applied, ...plan }, text }
    },
  },

  database: {
    usage: 'database',
    summary: 'Give ossia its own database user and schema',
    options: {
      apply: flag('Create them now, using DATABASE_URL'),
      name: value('Name for the user and the schema. Defaults to ossia'),
      dialect: value('postgres or mysql'),
    },
    async run({ flags }) {
      const root = findRoot(process.cwd())
      loadEnv(root)
      const admin = process.env.DATABASE_URL
      const setup = readSetup(root)
      const dialect =
        oneOf('dialect', flags.dialect, ['postgres', 'mysql']) ?? (admin ? dialectOf(admin) : setup.dialect)
      const usesOwn = setup.server && read(root, setup.server)?.includes('ownDatabase')
      const { sql, url } = planAccount(dialect, text(flags.name) ?? 'ossia', admin)
      const setting = `OSSIA_DATABASE_URL=${url}`
      if (!flags.apply) {
        const script = `${sql.join(';\n')};`
        const steps = `-- Run this as an administrator:\n\n${script}\n\n-- Then set this where your app runs, and keep it secret:\n-- ${setting}`
        return { data: { sql, url, applied: false }, text: steps }
      }
      if (!admin) throw new Problem('DATABASE_URL is not set', 'Set it to an administrator of the database.')
      const connection = await open(root, admin)
      try {
        for (const statement of sql) await connection.database.query(statement, [])
      } finally {
        await connection.close()
      }
      const lines = [
        'Created a user and schema for ossia. Put this in .env.local, and keep it secret:',
        `\n${setting}\n`,
        ...(usesOwn
          ? []
          : [
              'ossia.server.ts still uses your own client. `npx ossia init --own-user` shows what to change.\n',
            ]),
        'Then run `npx ossia doctor`, which creates the tables.',
      ]
      return { data: { sql, url, applied: true }, text: lines.join('\n') }
    },
  },

  split: {
    usage: 'split <file>',
    summary: 'Start testing a component',
    options: {
      goal: value('What you want more of, such as signup.completed'),
      id: value('Name for the test. Defaults to one based on the file'),
      unit: value('visitor (default) or account'),
      days: value('How long to take on new people. Defaults to 28'),
      window: value('Days each person has to reach the goal. Defaults to 7'),
    },
    run({ args, flags }) {
      const text = (name: string) => (typeof flags[name] === 'string' ? { [name]: flags[name] } : {})
      const number = (name: string) =>
        typeof flags[name] === 'string' ? { [name]: Number(flags[name]) } : {}
      const result = split(findRoot(process.cwd()), required(args[0], 'a component file'), {
        ...text('goal'),
        ...text('id'),
        ...text('unit'),
        ...number('days'),
        ...number('window'),
      })
      const lines = [`Testing ${bold(result.id)}. Now edit ${bold(result.B)}.`]
      if (result.newGoal) {
        const { name, source } = result.newGoal
        lines.push(
          source === 'browser'
            ? `Added the goal ${name}, recorded by clicks on data-goal="${name}".`
            : `Added the goal ${name}. Record it on the server with track('${name}').`,
        )
      }
      return { data: result, text: lines.join('\n') }
    },
  },

  generate: {
    usage: 'generate',
    summary: 'Update generated files after changing variants by hand',
    options: { watch: flag('Keep running'), force: flag('Overwrite generated files that were edited') },
    async run({ flags }) {
      const root = findRoot(process.cwd())
      if (flags.watch) {
        watchProject(root, (message) => console.log(message))
        await new Promise(() => {})
      }
      const { changed, problems } = generate(root, { write: true, force: flags.force === true })
      const text = changed.length > 0 ? `Updated ${changed.join(', ')}` : 'Everything is up to date.'
      return outcome({ changed, problems }, problems.length > 0 && changed.length === 0 ? '' : text)
    },
  },

  check: {
    usage: 'check',
    summary: 'Fail if generated files are out of date, for CI',
    run() {
      const { changed, problems } = generate(findRoot(process.cwd()), { write: false })
      const stale = changed.map((file) => new Problem(`${file} is out of date`, 'Run `npx ossia generate`.'))
      const all = [...problems, ...stale]
      return outcome({ changed, problems: all }, all.length === 0 ? 'Everything is up to date.' : '')
    },
  },

  list: {
    usage: 'list',
    summary: 'Show the tests in this project',
    run() {
      const { tests, suffixes } = readProject(findRoot(process.cwd()))
      if (tests.length === 0)
        return { data: [], text: 'No tests yet. Start one with `npx ossia split <file>`.' }
      const rows = tests.map(({ id, version, goal, unit, file }) => [id, `v${version}`, goal, unit, file])
      return {
        data: tests.map((test) => ({ ...test, variants: variantPaths(test.file, suffixes) })),
        text: table([['Test', '', 'Goal', 'Unit', 'File'], ...rows], 'left'),
      }
    },
  },

  report: {
    usage: 'report [test]',
    summary: 'Show results',
    options: {
      version: value('An earlier version of the test'),
      url: value('Read from a deployed app, using OSSIA_TOKEN'),
      database,
    },
    async run({ args, flags }) {
      const filter = { id: args[0], version: text(flags.version) ? Number(flags.version) : undefined }
      const site = text(flags.url)
      if (site) {
        loadEnv(process.cwd())
        return showReports(await fetchReports(site, process.env.OSSIA_TOKEN, filter), filter.id)
      }
      return withStore(flags, async (store, root) => {
        const project = readProject(root)
        const reports = await readReports(store, project, filter)
        if (filter.id && reports.length === 0 && !project.tests.some((test) => test.id === filter.id)) {
          throw new Problem(`There is no test called ${filter.id}`, 'Run `npx ossia list` to see them.')
        }
        return showReports(reports, filter.id)
      })
    },
  },

  stop: {
    usage: 'stop <test>',
    summary: 'Stop taking new people into a test',
    options: { database },
    run: ({ args, flags }) =>
      withStore(flags, async (store) => {
        const id = required(args[0], 'a test')
        const [run] = await store.readRuns('where id = ?', [id])
        if (!run) throw new Problem(`${id} has not started`, 'Run `npx ossia report` to see running tests.')
        if (Date.now() >= closesAt(run)) {
          return { data: { stopped: id }, text: `${id} had already stopped taking new people.` }
        }
        await store.stopRun(run, Date.now())
        const text = `Stopped measuring ${id}. Visitors still see both variants until you promote one.`
        return { data: { stopped: id }, text }
      }),
  },

  promote: {
    usage: 'promote <test> <A|B>',
    summary: 'Keep one variant and end the test',
    options: {
      'dry-run': flag('Show the changes only'),
      'no-check': flag('Skip type checking'),
      force: flag('Delete variants that are not committed'),
    },
    run({ args, flags }) {
      const [id, variant] = [required(args[0], 'a test'), args[1]?.toUpperCase()]
      if (variant !== 'A' && variant !== 'B')
        throw new Problem('Choose a variant', `Run \`npx ossia promote ${id} B\`.`)
      const dryRun = flags['dry-run'] === true
      const result = promote(findRoot(process.cwd()), id, variant, {
        dryRun,
        check: !flags['no-check'],
        force: flags.force === true,
      })
      const [will, remove] = dryRun ? ['would now be', 'Would remove'] : ['is now', 'Removed']
      return {
        data: result,
        text: `${result.file} ${will} variant ${variant}. ${remove} ${result.removed.join(' and ')}.`,
      }
    },
  },

  plan: {
    usage: 'plan',
    summary: 'See how small a change your traffic can detect',
    options: {
      people: value('People who will see the test in total'),
      rate: value('Share who reach the goal today, such as 4.2%'),
    },
    run({ flags }) {
      const people = Number(String(flags.people ?? '').replaceAll(',', ''))
      const rate = Number.parseFloat(String(flags.rate ?? '')) / 100
      if (!(people >= 20) || !(rate > 0 && rate < 1)) {
        throw new Problem('Both numbers are needed', 'Try `npx ossia plan --people 3000 --rate 4.2%`.')
      }
      const change = detectable(rate, people)
      const earlier = [0.2, 0.5].filter((other) => other > rate * 1.5)
      const relative = (base: number) => `${Math.round((detectable(base, people) / base) * 100)}%`
      const lines = [
        `With ${count(people)} people and a rate of ${percent(rate)}, you would probably spot B reaching ${percent(rate + change)}.`,
        `That is a ${relative(rate)} improvement. Smaller ones may still show, with less certainty.`,
        ...(earlier.length > 0 ? ['', 'A goal that more people reach would show smaller improvements:'] : []),
        ...earlier.map((other) => `  at ${percent(other)}, an improvement of ${relative(other)}`),
      ]
      return { data: { people, rate, detectable: change }, text: lines.join('\n') }
    },
  },

  schema: {
    usage: 'schema',
    summary: 'Print the tables, to add to your own schema',
    options: { orm: value('drizzle, prisma or none'), dialect: value('postgres, mysql or sqlite') },
    run({ flags }) {
      const setup = readSetup(process.cwd())
      const orm = oneOf('orm', flags.orm, ['drizzle', 'prisma', 'none']) ?? setup.orm
      const dialect = oneOf('dialect', flags.dialect, ['postgres', 'mysql', 'sqlite']) ?? setup.dialect
      const text = { drizzle: drizzleSchema, prisma: prismaSchema, none: sqlFile }[orm](dialect)
      return { data: { orm, dialect, schema: text }, text }
    },
  },

  prune: {
    usage: 'prune',
    summary: 'Finish tests that are over and delete individual rows',
    options: { database },
    run: ({ flags }) =>
      withStore(flags, async (store) => {
        const result = await store.prune(Date.now())
        const text =
          result.finished.length > 0 ? `Finished ${result.finished.join(', ')}.` : 'Nothing to finish.'
        return { data: result, text }
      }),
  },

  doctor: {
    usage: 'doctor',
    summary: 'Check the setup',
    options: { database },
    async run({ flags }) {
      const checks = await runDoctor(findRoot(process.cwd()), text(flags.database))
      const lines = checks.map(({ name, ok, fix }) => `${ok ? '✓' : '✗'} ${name}${fix ? `\n  ${fix}` : ''}`)
      return { data: checks, text: lines.join('\n'), failed: checks.some((check) => !check.ok) }
    },
  },
}

const text = (flag: string | boolean | undefined) => (typeof flag === 'string' ? flag : undefined)
const indent = (block: string) => block.replaceAll(/^(?=.)/gm, '  ')

function required(argument: string | undefined, what: string): string {
  if (argument) return argument
  throw new Problem(`Expected ${what}`, 'Add `--help` to see how to use this command.')
}

function oneOf<T extends string>(
  name: string,
  given: string | boolean | undefined,
  allowed: T[],
): T | undefined {
  if (given === undefined) return undefined
  const match = allowed.find((each) => each === given)
  if (match) return match
  throw new Problem(`--${name} cannot be ${given}`, `Use ${allowed.join(', ')}.`)
}

function outcome({ changed, problems }: { changed: string[]; problems: Problem[] }, done: string): Result {
  return {
    data: { changed, problems: problems.map(({ message, fix }) => ({ message, fix })) },
    text: [done, ...problems.map(({ message, fix }) => `✗ ${message}\n  ${fix}`)].filter(Boolean).join('\n'),
    failed: problems.length > 0,
  }
}

function showReports(reports: Report[], id?: string): Result {
  if (id && reports.length === 0) {
    throw new Problem(`${id} has no results yet`, 'They appear once someone has seen it.')
  }
  const text = reports.map(formatReport).join(`\n\n${dim('─'.repeat(40))}\n\n`)
  return { data: id ? reports[0] : reports, text: text || 'No results yet.' }
}

async function withStore(flags: Input['flags'], use: (store: Store, root: string) => Promise<Result>) {
  const root = findRoot(process.cwd())
  const connection = await connect(root, text(flags.database))
  try {
    return await use(createStore(connection.database), root)
  } finally {
    await connection.close()
  }
}

async function confirm(changes: string): Promise<boolean> {
  if (!process.stdin.isTTY)
    throw new Problem('Cannot ask before making changes', 'Pass `--yes` or `--dry-run`.')
  console.log(`${changes}\n`)
  const terminal = createInterface({ input: process.stdin, output: process.stdout })
  const answer = await terminal.question('Make these changes? [Y/n] ')
  terminal.close()
  return !/^n/i.test(answer.trim())
}

function help(): string {
  const rows = Object.values(commands).map(({ usage, summary }) => [`  ${usage}`, summary])
  return [
    `${bold('ossia')} ${dim(pkg.version)}  ${pkg.description}`,
    `${bold('Commands')}\n${list(rows)}`,
    `Add ${bold('--help')} to a command for its options, or ${bold('--json')} for output that programs can read.`,
    'https://github.com/piccolecose/ossia',
  ].join('\n\n')
}

function commandHelp({ usage, summary, options = {} }: Command): string {
  const rows = Object.entries({ ...options, json: flag('Print JSON') }).map(([name, option]) => [
    `  --${name}${option.type === 'string' ? ' <value>' : ''}`,
    option.help,
  ])
  return `${summary}\n\n${bold('Usage')}\n  ossia ${usage}\n\n${bold('Options')}\n${list(rows)}`
}

async function main(argv: string[]): Promise<Result> {
  const [name, ...rest] = argv
  if (name === '--version' || name === '-v') return { data: pkg.version, text: pkg.version }
  if (!name || name === '--help' || name === '-h' || name === 'help')
    return { data: Object.keys(commands), text: help() }
  const command = Object.hasOwn(commands, name) ? commands[name] : undefined
  if (!command) throw new Problem(`There is no command called ${name}`, 'Run `npx ossia` to see them all.')

  const options: ParseArgsOptionsConfig = { json: { type: 'boolean' }, help: { type: 'boolean', short: 'h' } }
  for (const [option, { type }] of Object.entries(command.options ?? {})) options[option] = { type }
  if (options.yes) options.yes = { type: 'boolean', short: 'y' }
  const { values, positionals } = parse(rest, options)
  if (values.help) return { data: command, text: commandHelp(command) }
  return command.run({ args: positionals, flags: values as Input['flags'] })
}

function parse(args: string[], options: ParseArgsOptionsConfig) {
  try {
    return parseArgs({ args, options, allowPositionals: true })
  } catch (error) {
    throw new Problem((error as Error).message, 'Add `--help` to see the options.')
  }
}

const argv = process.argv.slice(2)
const json = argv.includes('--json')
try {
  const { data, text, failed } = await main(argv)
  console.log(json ? JSON.stringify(data, null, 2) : text)
  process.exitCode = failed ? 1 : 0
} catch (error) {
  const { message, fix } =
    error instanceof Problem ? error : { message: (error as Error).message, fix: undefined }
  if (json) console.log(JSON.stringify({ error: message, fix }, null, 2))
  else console.error(`✗ ${message}${fix ? `\n  ${fix}` : ''}`)
  // Only the stack, because an error about an address can also hold the password.
  if (!(error instanceof Problem) && process.env.OSSIA_DEBUG) console.error((error as Error).stack)
  process.exitCode = 1
}
