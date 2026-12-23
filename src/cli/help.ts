import pkg from '../../package.json' with { type: 'json' }
import type { Command } from './commands.ts'
import { accent, bold, dim, indent, table } from './terminal.ts'

export function help(commands: Record<string, Command>): string {
  const groups = Object.entries(Object.groupBy(Object.values(commands), (command) => command.group))
  const all = Object.values(commands)
  const width = Math.max(...all.map(({ usage }) => usage.length))
  const sections = groups.map(([group, members]) =>
    section(group, table(members.map(({ usage, summary }) => [accent(usage.padEnd(width)), summary]))),
  )
  return [
    `${bold('ossia')} ${dim(pkg.version)}\n${pkg.description}`,
    ...sections,
    section('Examples', 'npx ossia split src/components/Hero.tsx --goal signup\nnpx ossia report hero'),
    dim('Add --help to a command for its options, or --json for output that programs can read.\n') +
      dim('Docs: https://github.com/piccolecose/ossia'),
  ].join('\n\n')
}

export function commandHelp({ usage, summary, example, options = {} }: Command): string {
  const rows = Object.entries({ ...options, json: { type: 'boolean', help: 'Print JSON' } }).map(
    ([name, option]) => [
      accent(`${name === 'yes' ? '-y, ' : ''}--${name}${option.type === 'string' ? ' <value>' : ''}`),
      option.help,
    ],
  )
  return [
    summary,
    section('Usage', `ossia ${usage}`),
    ...(example ? [section('Example', `npx ossia ${example}`)] : []),
    section('Options', table(rows)),
  ].join('\n\n')
}

const section = (title: string, body: string) => `${bold(title)}\n${indent(body)}`
