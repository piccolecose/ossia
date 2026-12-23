import { type ParseArgsOptionsConfig, parseArgs } from 'node:util'
import pkg from '../../package.json' with { type: 'json' }
import { Problem } from '../generate/problem.ts'
import { type Command, commands, type Input, type Result } from './commands.ts'
import { didYouMean, explain } from './explain.ts'
import { commandHelp, help } from './help.ts'
import { cross, prose } from './terminal.ts'

async function main([name, ...rest]: string[]): Promise<Result> {
  if (name === '--version' || name === '-v') return { data: pkg.version, text: pkg.version }
  const wantsHelp = !name || name === '--help' || name === '-h' || name === 'help'
  if (wantsHelp && !rest[0]) return { data: Object.keys(commands), text: help(commands) }

  const command = findCommand(wantsHelp ? rest[0] : name)
  if (wantsHelp) return { data: command, text: commandHelp(command) }
  const { values, positionals } = parse(rest, command)
  if (values.help) return { data: command, text: commandHelp(command) }
  return command.run({ args: positionals, flags: values as Input['flags'] })
}

function findCommand(name = ''): Command {
  const command = Object.hasOwn(commands, name) ? commands[name] : undefined
  if (command) return command
  const fix = didYouMean(name, Object.keys(commands), 'Run `npx ossia` to see them all.')
  throw new Problem(`There is no command called ${name}`, fix)
}

function parse(args: string[], command: Command) {
  const options: ParseArgsOptionsConfig = { json: { type: 'boolean' }, help: { type: 'boolean', short: 'h' } }
  for (const [name, { type }] of Object.entries(command.options ?? {})) options[name] = { type }
  if (options.yes) options.yes = { type: 'boolean', short: 'y' }
  try {
    return parseArgs({ args, options, allowPositionals: true })
  } catch (error) {
    const { code, message } = error as NodeJS.ErrnoException
    const unknown = code === 'ERR_PARSE_ARGS_UNKNOWN_OPTION' ? /'(-[^']*)'/.exec(message)?.[1] : undefined
    const advice = 'Add `--help` to see the options.'
    if (!unknown) throw new Problem(message, advice)
    const known = Object.keys(options).map((name) => `--${name}`)
    throw new Problem(`There is no option ${unknown}`, didYouMean(unknown, known, advice))
  }
}

const argv = process.argv.slice(2)
const json = argv.includes('--json')
try {
  const { data, text, failed } = await main(argv)
  console.log(json ? JSON.stringify(data, null, 2) : text)
  process.exitCode = failed ? 1 : 0
} catch (error) {
  const { message, fix } = explain(error)
  const { stderr } = process
  if (json) console.log(JSON.stringify({ error: message, fix }, null, 2))
  else console.error(`${cross(stderr)} ${message}${fix ? `\n  ${prose(fix, stderr)}` : ''}`)
  // Only the stack, because an error about an address can also hold the password.
  if (!(error instanceof Problem) && process.env.OSSIA_DEBUG) console.error((error as Error).stack)
  process.exitCode = 1
}
