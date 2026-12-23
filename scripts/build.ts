import { execFileSync } from 'node:child_process'
import { rmSync } from 'node:fs'
import { build } from 'esbuild'

rmSync('dist', { recursive: true, force: true })
execFileSync('node_modules/.bin/tsc', ['-p', 'tsconfig.build.json'], { stdio: 'inherit' })

const shared = {
  bundle: true,
  minifySyntax: true,
  legalComments: 'none',
  platform: 'node',
  target: 'node22',
  format: 'esm',
} as const

// These two run in Node and need a parser, which is bundled so that ossia has no dependencies.
await build({
  ...shared,
  entryPoints: { cli: 'src/cli/bin.ts' },
  outdir: 'dist',
  chunkNames: 'cli-[hash]',
  splitting: true,
  banner: { js: '#!/usr/bin/env -S node --disable-warning=ExperimentalWarning' }, // For node:sqlite.
})
await build({ ...shared, entryPoints: ['src/next.ts'], outfile: 'dist/next.js' })
rmSync('dist/generate', { recursive: true })
