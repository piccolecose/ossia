// Draws the pictures in the README and docs from real output: FORCE_COLOR=1 node scripts/screenshot.ts
import { chromium } from '@playwright/test'
import { build } from 'esbuild'
import { formatReport } from '../src/cli/results.ts'
import { sample } from '../test/sample.ts'

const STYLES: Record<string, string> = {
  1: 'font-weight: bold',
  2: 'opacity: 0.6',
  34: 'color: #7aa2f7',
  35: 'color: #bb9af7',
}
const output = `\u001B[2m$\u001B[22m npx ossia report hero\n\n${formatReport(sample)}`
// oxlint-disable-next-line no-control-regex
const terminal = output.replaceAll(/\u001B\[(\d+)m/g, (_, code: string) => {
  const style = STYLES[code]
  return style ? `<span style="${style}">` : '</span>'
})

// The dashboard is a server component. Rendering it outside Next.js needs a stand-in for `connection()`.
await build({
  stdin: {
    contents: `
      import { renderToReadableStream } from 'react-dom/server'
      import { Dashboard } from './src/dashboard/index.tsx'
      import { sample } from './test/sample.ts'
      const ossia = { authorize: async () => true, reports: async () => [sample] }
      const stream = await renderToReadableStream(<Dashboard ossia={ossia} />)
      await stream.allReady
      export default await new Response(stream).text()`,
    loader: 'tsx',
    resolveDir: '.',
  },
  bundle: true,
  outfile: 'node_modules/.cache/ossia-dashboard.mjs',
  external: ['react', 'react-dom'],
  platform: 'node',
  format: 'esm',
  jsx: 'automatic',
  logLevel: 'error',
  plugins: [
    {
      name: 'next-server',
      setup(plugin) {
        plugin.onResolve({ filter: /^next\/server$/ }, () => ({ path: 'next/server', namespace: 'stand-in' }))
        plugin.onLoad({ filter: /.*/, namespace: 'stand-in' }, () => ({
          contents: 'export const connection = async () => {}',
        }))
      },
    },
  ],
})
const { default: dashboard } = (await import(`${process.cwd()}/node_modules/.cache/ossia-dashboard.mjs`)) as {
  default: string
}

const browser = await chromium.launch()

async function capture(path: string, width: number, html: string) {
  const page = await browser.newPage({ viewport: { width, height: 100 }, deviceScaleFactor: 2 })
  await page.setContent(`<body style="margin: 0; background: transparent">${html}`)
  await page.screenshot({ path, fullPage: true, omitBackground: true })
  await page.close()
}

await capture(
  'docs/images/report.png',
  760,
  `<pre style="margin: 0; padding: 28px 32px; border-radius: 12px; background: #1a1b26; color: #c0caf5;
    font: 15px/1.5 'DejaVu Sans Mono', Menlo, monospace">${terminal}</pre>`,
)
await capture(
  'docs/images/dashboard.png',
  900,
  `<style>.ossia section:first-of-type { border-top: 0 }</style>
  <div style="padding: 0 32px; border-radius: 12px; border: 1px solid #d0d7de; background: #fff; color: #1f2328;
    font-family: system-ui, sans-serif">${dashboard}</div>`,
)
await browser.close()
