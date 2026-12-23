// Draws the picture in the README from real output: FORCE_COLOR=1 node scripts/screenshot.ts
import { chromium } from '@playwright/test'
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
const html = output.replaceAll(/\u001B\[(\d+)m/g, (_, code: string) => {
  const style = STYLES[code]
  return style ? `<span style="${style}">` : '</span>'
})

const browser = await chromium.launch()
const page = await browser.newPage({ viewport: { width: 760, height: 100 }, deviceScaleFactor: 2 })
await page.setContent(`<body style="margin: 0; background: transparent">
  <pre style="margin: 0; padding: 28px 32px; border-radius: 12px; background: #1a1b26; color: #c0caf5;
    font: 15px/1.5 'DejaVu Sans Mono', Menlo, monospace">${html}</pre>`)
await page.screenshot({ path: 'docs/images/report.png', fullPage: true, omitBackground: true })
await browser.close()
