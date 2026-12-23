import { gzipSync } from 'node:zlib'
import { build } from 'esbuild'

const LIMIT = 2_048

// Everything ossia can add to a page, without React itself.
const { outputFiles } = await build({
  stdin: {
    contents: `export * from './dist/browser/select.js'; export * from './dist/browser/goals.js'; export * from './dist/browser/context.js'`,
    resolveDir: '.',
  },
  bundle: true,
  minify: true,
  write: false,
  format: 'esm',
  external: ['react', 'react/jsx-runtime'],
  define: { 'process.env.NODE_ENV': '"production"' },
})
const size = gzipSync(outputFiles[0]?.contents ?? '').length
console.log(`Browser code: ${size} bytes gzipped (limit ${LIMIT})`)
if (size > LIMIT) process.exitCode = 1
