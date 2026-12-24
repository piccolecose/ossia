import { execFileSync, spawn } from 'node:child_process'
import { cpSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { appFolder, type Mode, modes } from './modes.ts'

const mode = process.argv[2] as Mode
const cwd = appFolder(mode)
const env = { ...process.env, MODE: mode, NEXT_TELEMETRY_DISABLED: '1', OSSIA_TOKEN: 'e2e-token-for-tests' }
const run = (command: string, ...args: string[]) =>
  execFileSync(command, args, { cwd, env, stdio: 'inherit' })
const next = join(import.meta.dirname, '../node_modules/.bin/next')
const ossia = (...args: string[]) => run('node', 'node_modules/@piccolecose/ossia/dist/cli.js', ...args)

// Install
rmSync(cwd, { recursive: true, force: true })
cpSync(join(import.meta.dirname, 'app'), cwd, { recursive: true })
mkdirSync(join(cwd, 'node_modules/@piccolecose/ossia'), { recursive: true })
const tarball = readdirSync(join(cwd, '..')).find((file) => file.endsWith('.tgz')) ?? ''
run('tar', '-xzf', join('..', tarball), '-C', 'node_modules/@piccolecose/ossia', '--strip-components=1')

// Set up
ossia('init', '--yes', '--dialect', 'sqlite')
const db = new DatabaseSync(join(cwd, 'data.db'))
// The tests read this file while the app writes to it.
db.exec('pragma journal_mode = wal')
db.exec(readFileSync(join(cwd, 'ossia.sql'), 'utf8'))
db.close()
const server = join(cwd, 'src/ossia.server.ts')
writeFileSync(server, readFileSync(server, 'utf8').replace('config,', 'config,\n  authorize: () => true,'))

// Start some tests
for (const component of ['components/Hero', 'components/Buy', 'components/Offer', 'app/pricing/page']) {
  ossia('split', `src/${component}.tsx`, '--goal', 'signup')
  const variant = join(cwd, `src/${component}_B.tsx`)
  writeFileSync(variant, readFileSync(variant, 'utf8').replaceAll(/ A\b/g, ' B'))
}
const config = JSON.parse(readFileSync(join(cwd, 'ossia.json'), 'utf8'))
config.goals['demo.opened'] = 'browser'
writeFileSync(join(cwd, 'ossia.json'), JSON.stringify(config))

const port = String(modes[mode].port)
if (mode !== 'dev') run(next, 'build', ...(mode === 'webpack' ? ['--webpack'] : []))
const child = spawn(next, [mode === 'dev' ? 'dev' : 'start', '-p', port], { cwd, env, stdio: 'inherit' })
process.on('SIGTERM', () => child.kill())
