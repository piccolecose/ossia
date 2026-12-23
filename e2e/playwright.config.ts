import { defineConfig, devices } from '@playwright/test'
import { type Mode, modes } from './modes.ts'

const wanted = (process.env.MODES?.split(',') ?? Object.keys(modes)) as Mode[]
const url = (mode: Mode) => `http://localhost:${modes[mode].port}${modes[mode].base}`

export default defineConfig({
  testDir: '.',
  outputDir: '.results',
  workers: 2,
  forbidOnly: Boolean(process.env.CI),
  use: { ...devices['Desktop Chrome'] },
  projects: wanted.map((name) => ({ name, use: { baseURL: url(name) } })),
  webServer: wanted.map((mode) => ({
    command: `node serve.ts ${mode}`,
    url: url(mode),
    timeout: 180_000,
    stderr: 'ignore',
    gracefulShutdown: { signal: 'SIGTERM', timeout: 2_000 },
  })),
})
