import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { createInterface } from 'node:readline/promises'
import { count, percent } from '../core/format.ts'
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
import { didYouMean } from './explain.ts'
import { applyPlan, planInit } from './init.ts'
import { fetchReports } from './remote.ts'
import { formatReport } from './results.ts'
import { drizzleSchema, prismaSchema, sqlFile } from './schema.ts'
import { readSetup } from './setup.ts'
import {
  accent,
  bold,
  caution,
  cross,
  dim,
  good,
  indent,
  prose,
  table,
  tick,
  whileShowing,
} from './terminal.ts'

export interface Result {
  /** Printed with `--json`. */
  data: unknown
  text: string
  /** Exit with an error even though the command itself worked. */
  failed?: boolean
}

export interface Input {
  args: string[]
  flags: Record<string, string | boolean | undefined>
}

export interface Command {
  group: 'Set up' | 'Run a test' | 'Maintain'
  usage: string
  summary: string
  example?: string
  options?: Record<string, Option>
  run(input: Input): Promise<Result> | Result
}

interface Option {
  type: 'string' | 'boolean'
  help: string
}

const flag = (summary: string): Option => ({ type: 'boolean', help: summary })
const value = (summary: string): Option => ({ type: 'string', help: summary })
const database = value('Database address. Defaults to OSSIA_DATABASE_URL, then DATABASE_URL')

export const commands: Record<string, Command> = {
  init: {
    group: 'Set up',
    usage: 'init',
    summary: 'Add ossia to this project',
    example: 'init --dry-run',
    options: {
      yes: flag('Apply without asking'),
      'dry-run': flag('Show the changes only'),
      dialect: value('postgres, mysql or sqlite'),
      orm: value('drizzle, prisma or none'),
      'own-user': flag('Connect as a separate database user, for extra security'),
      operators: value('Emails that may see results, separated by commas'),
      test: value('A component to start testing'),
      goal: value('What the test should get more of, such as signup'),
    },
    async run({ flags }) {
      const root = process.cwd()
      const asking = process.stdin.isTTY && !flags.yes && !flags['dry-run'] && !flags.json
      const answers = asking ? await askSetup(root, flags) : flags
      const operators = given(answers.operators)
        ?.split(',')
        .map((email) => email.trim())
        .filter(Boolean)
      const plan = planInit(root, {
        ownUser: flags['own-user'] === true,
        orm: oneOf('orm', flags.orm, ['drizzle', 'prisma', 'none']),
        dialect: oneOf('dialect', flags.dialect, ['postgres', 'mysql', 'sqlite']),
        operators,
      })
      const summary = plan.files
        .map(({ path, action }) => `  ${(action === 'create' ? good : caution)(action)}  ${path}`)
        .join('\n')
      const changes =
        plan.files.length > 0 ? `${bold('Changes')}\n${summary}` : 'Every file is already in place.'
      const asked = plan.files.length > 0 && !flags['dry-run'] && flags.yes !== true
      const applied = plan.files.length > 0 && !flags['dry-run'] && (!asked || (await confirm(changes)))
      if (applied) applyPlan(root, plan)
      const test = given(answers.test)
      const started =
        test && (applied || plan.files.length === 0) && !flags['dry-run']
          ? startTest(root, test, { goal: given(answers.goal) })
          : undefined
      const text = [
        ...(asked ? [] : [changes]),
        ...(asked && !applied ? ['Nothing was changed.'] : []),
        ...plan.manual.map(
          ({ title, code }) => `${caution('!')} ${bold(`Do this yourself: ${title}`)}\n${indent(code)}`,
        ),
        ...(started ? [started.text] : []),
        `${bold('Next')}\n${indent((started ? plan.next.filter((step) => !step.includes('split')) : plan.next).join('\n'))}`,
      ].join('\n\n')
      return { data: { applied, ...plan, test: started?.data }, text }
    },
  },

  doctor: {
    group: 'Set up',
    usage: 'doctor',
    summary: 'Check the setup',
    options: { database },
    async run({ flags }) {
      const checks = await runDoctor(findRoot(process.cwd()), given(flags.database))
      const lines = checks.map(
        ({ name, ok, fix }) => `${ok ? tick() : cross()} ${name}${fix ? `\n  ${prose(fix)}` : ''}`,
      )
      return { data: checks, text: lines.join('\n'), failed: checks.some((check) => !check.ok) }
    },
  },

  database: {
    group: 'Set up',
    usage: 'database',
    summary: 'Give ossia its own database user, for extra security',
    example: 'database --apply',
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
      const { sql, url } = planAccount(dialect, given(flags.name) ?? 'ossia', admin)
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

  schema: {
    group: 'Set up',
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

  split: {
    group: 'Run a test',
    usage: 'split <file>',
    summary: 'Start testing a component',
    example: 'split src/components/Hero.tsx --goal signup',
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
      return startTest(findRoot(process.cwd()), required(args[0], 'a component file'), {
        ...text('goal'),
        ...text('id'),
        ...text('unit'),
        ...number('days'),
        ...number('window'),
      })
    },
  },

  report: {
    group: 'Run a test',
    usage: 'report [test]',
    summary: 'Show results',
    example: 'report hero --url https://example.com',
    options: {
      version: value('An earlier version of the test'),
      url: value('Read from a deployed app, using OSSIA_TOKEN'),
      database,
    },
    async run({ args, flags }) {
      const filter = { id: args[0], version: given(flags.version) ? Number(flags.version) : undefined }
      const site = given(flags.url)
      if (site) {
        loadEnv(process.cwd())
        const reports = whileShowing('Reading results', () =>
          fetchReports(site, process.env.OSSIA_TOKEN, filter),
        )
        return showReports(await reports, filter.id)
      }
      return withStore(flags, async (store, root) => {
        const project = readProject(root)
        const reports = await readReports(store, project, filter)
        if (filter.id && reports.length === 0 && !project.tests.some((test) => test.id === filter.id)) {
          const known = project.tests.map((test) => test.id)
          throw new Problem(
            `There is no test called ${filter.id}`,
            didYouMean(filter.id, known, 'Run `npx ossia list` to see them.'),
          )
        }
        return showReports(reports, filter.id)
      })
    },
  },

  stop: {
    group: 'Run a test',
    usage: 'stop <test>',
    summary: 'Stop taking new people into a test',
    example: 'stop hero',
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
    group: 'Run a test',
    usage: 'promote <test> <A|B>',
    summary: 'Keep one variant and end the test',
    example: 'promote hero B',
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
      const root = findRoot(process.cwd())
      const options = { dryRun, check: !flags['no-check'], force: flags.force === true }
      const result = whileShowing('Checking types', () => promote(root, id, variant, options))
      const [will, remove] = dryRun ? ['would now be', 'Would remove'] : ['is now', 'Removed']
      return {
        data: result,
        text: `${dryRun ? '' : `${tick()} `}${result.file} ${will} variant ${variant}. ${remove} ${result.removed.join(' and ')}.`,
      }
    },
  },

  plan: {
    group: 'Run a test',
    usage: 'plan',
    summary: 'See how small a change your traffic can detect',
    example: 'plan --people 3000 --rate 4.2%',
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

  list: {
    group: 'Maintain',
    usage: 'list',
    summary: 'Show the tests in this project',
    run() {
      const { tests, suffixes } = readProject(findRoot(process.cwd()))
      if (tests.length === 0)
        return { data: [], text: prose('No tests yet. Start one with `npx ossia split <file>`.') }
      const rows = tests.map(({ id, version, goal, unit, file }) => [id, `v${version}`, goal, unit, file])
      return {
        data: tests.map((test) => ({ ...test, variants: variantPaths(test.file, suffixes) })),
        text: table([['Test', '', 'Goal', 'Unit', 'File'].map((title) => dim(title)), ...rows]),
      }
    },
  },

  generate: {
    group: 'Maintain',
    usage: 'generate',
    summary: 'Update generated files after changing variants by hand',
    example: 'generate --watch',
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
    group: 'Maintain',
    usage: 'check',
    summary: 'Fail if generated files are out of date, for CI',
    run() {
      const { changed, problems } = generate(findRoot(process.cwd()), { write: false })
      const stale = changed.map((file) => new Problem(`${file} is out of date`, 'Run `npx ossia generate`.'))
      const all = [...problems, ...stale]
      return outcome({ changed, problems: all }, all.length === 0 ? 'Everything is up to date.' : '')
    },
  },

  prune: {
    group: 'Maintain',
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
}

const given = (option: string | boolean | undefined) => (typeof option === 'string' ? option : undefined)

function required(argument: string | undefined, what: string): string {
  if (argument) return argument
  throw new Problem(`Expected ${what}`, 'Add `--help` to see how to use this command.')
}

function oneOf<T extends string>(
  name: string,
  chosen: string | boolean | undefined,
  allowed: T[],
): T | undefined {
  if (chosen === undefined) return undefined
  const match = allowed.find((each) => each === chosen)
  if (match) return match
  throw new Problem(`--${name} cannot be ${chosen}`, `Use ${allowed.join(', ')}.`)
}

function outcome({ changed, problems }: { changed: string[]; problems: Problem[] }, done: string): Result {
  return {
    data: { changed, problems: problems.map(({ message, fix }) => ({ message, fix })) },
    text: [done, ...problems.map(({ message, fix }) => `${cross()} ${message}\n  ${prose(fix)}`)]
      .filter(Boolean)
      .join('\n'),
    failed: problems.length > 0,
  }
}

function showReports(reports: Report[], id?: string): Result {
  if (id && reports.length === 0) {
    throw new Problem(`${id} has no results yet`, 'They appear once someone has seen it.')
  }
  const all = reports.map((report) => formatReport(report)).join('\n\n\n')
  return { data: id ? reports[0] : reports, text: all || 'No results yet.' }
}

async function withStore(flags: Input['flags'], run: (store: Store, root: string) => Promise<Result>) {
  const root = findRoot(process.cwd())
  const connection = await connect(root, given(flags.database))
  try {
    return await run(createStore(connection.database), root)
  } finally {
    await connection.close()
  }
}

function startTest(root: string, file: string, options: Parameters<typeof split>[2]): Result {
  const result = split(root, file, options)
  const lines = [`${tick()} Testing ${bold(result.id)}. Now edit ${accent(result.B)}.`]
  if (result.newGoal) {
    const { name, source } = result.newGoal
    lines.push(
      source === 'browser'
        ? `Added the goal ${name}, recorded by clicks on data-goal="${name}".`
        : `Added the goal ${name}. Record it on the server with track('${name}').`,
    )
  }
  for (const importer of result.clientImporters) {
    lines.push(
      caution(`! ${importer} is a client component that imports it.`) +
        ' Wrap the pages that use it in <ossia.Provider>, or everyone there sees A.',
    )
  }
  if (result.pages.length > 0) {
    lines.push(
      caution(`! ${result.pages.join(', ')} will render on every request.`) +
        ' A CDN cannot cache a page while part of it is tested.',
    )
  }
  return { data: result, text: lines.join('\n') }
}

/** Ask for what `init` cannot find out by itself. Enter skips each question. */
async function askSetup(root: string, flags: Input['flags']): Promise<Input['flags']> {
  const terminal = createInterface({ input: process.stdin, output: process.stdout })
  const ask = async (question: string) => (await terminal.question(`${bold(question)} `)).trim()
  try {
    const setup = readSetup(root)
    const operators =
      given(flags.operators) ??
      (setup.auth && !setup.server
        ? await ask('Who may see results? Enter emails separated by commas, or press Enter to skip:')
        : undefined)
    let test = given(flags.test)
    while (test === undefined) {
      const answer = await ask(
        'Which component should be tested first? Enter its file, or press Enter to skip:',
      )
      if (!answer || (/\.[jt]sx$/.test(answer) && existsSync(join(root, answer)))) test = answer
      else console.log(dim(`  ${answer} is not a .tsx or .jsx file in this project.`))
    }
    const goal =
      given(flags.goal) ??
      (test
        ? await ask(
            'What should it get more of, such as signup? Press Enter for engaged, which counts visits to a second page:',
          )
        : undefined)
    return { ...flags, operators, test, goal }
  } finally {
    terminal.close()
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
