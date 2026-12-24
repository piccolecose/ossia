import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { IdAttributePlugin } from '@11ty/eleventy'
import { renderDashboard } from '../scripts/dashboard.ts'
import { assign, unitKey } from '../src/core/assign.ts'

const DOCS = 'docs'
const SITE = 'https://ossia.joshghent.com'

/** The sidebar, in reading order. Every file in docs/ has to be here. */
const sections = [
  {
    name: 'Guides',
    pages: {
      index: 'How it works',
      'getting-started': 'Getting started',
      'first-test': 'Your first test',
      production: 'Production',
      components: 'Components',
      goals: 'Goals',
      results: 'Reading results',
      privacy: 'Privacy',
      databases: 'Databases',
      troubleshooting: 'Fixing problems',
    },
  },
  {
    name: 'Reference',
    pages: { cli: 'Commands', configuration: 'Configuration', api: 'Server API', design: 'Design notes' },
  },
]

const docUrl = (name) => (name === 'index' ? '/docs/' : `/docs/${name}/`)

/** Turn a guide written for GitHub into a page: its links, pictures and description. */
function readDoc(name) {
  const source = readFileSync(`${DOCS}/${name}.md`, 'utf8')
  const heading = /^# (.+)$/m.exec(source)?.[1] ?? name
  const paragraph = source
    .replace(/^# .+$/m, '')
    .split(/\n\s*\n/)
    .find((block) => /^\w/.test(block.trim()))
  const text = `${heading}. ${paragraph ?? ''} Part of the ossia documentation, for A/B testing React components in Next.js.`
    .replaceAll(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replaceAll(/[`*_]/g, '')
    .replaceAll(/\s+/g, ' ')
  return {
    heading,
    description: text.length > 155 ? `${text.slice(0, 152).replace(/\s\S*$/, '')}…` : text,
    content: source
      .replaceAll(/\]\((?:\.\/)?([\w-]+)\.md(#[\w-]+)?\)/g, (_, to, hash = '') => `](${docUrl(to)}${hash})`)
      .replaceAll('./images/', '/images/'),
  }
}

/** The report from the README, as the command prints it. */
async function sampleReport() {
  process.env.FORCE_COLOR = '1'
  const { formatReport } = await import('../src/cli/results.ts')
  const { sample } = await import('../test/sample.ts')
  const names = { 1: 'bold', 2: 'dim', 34: 'variant-a', 35: 'variant-b' }
  // oxlint-disable-next-line no-control-regex
  return formatReport(sample).replaceAll(/\u001B\[(\d+)m/g, (_, code) =>
    names[code] ? `<span class="${names[code]}">` : '</span>',
  )
}

/** Visitors for the demo. ossia decides which variant each one gets. */
const visitors = () =>
  Array.from({ length: 60 }, () => {
    const id = crypto.randomUUID()
    return { id: id.slice(0, 8), variant: assign({ id: 'hero', version: 1 }, unitKey('visitor', id)) }
  })

export default function (eleventy) {
  const listed = new Set(sections.flatMap(({ pages }) => Object.keys(pages)))
  const files = readdirSync(DOCS).filter((file) => file.endsWith('.md'))
  for (const file of files) {
    const name = file.slice(0, -3)
    if (!listed.has(name)) throw new Error(`Add docs/${file} to the sidebar in site/eleventy.config.js`)
    const { content, heading, description } = readDoc(name)
    eleventy.addTemplate(`docs/${name}.md`, content, {
      layout: 'docs.njk',
      permalink: `${docUrl(name)}index.html`,
      title: name === 'index' ? 'How ossia works: documentation' : `${heading}: ossia documentation`,
      description,
      source: `https://github.com/piccolecose/ossia/blob/main/docs/${file}`,
    })
  }

  const { version } = JSON.parse(readFileSync('package.json', 'utf8'))
  eleventy.addGlobalData('site', { url: SITE, version })
  eleventy.addGlobalData(
    'sidebar',
    sections.map(({ name, pages }) => ({
      name,
      pages: Object.entries(pages).map(([page, label]) => ({ label, url: docUrl(page) })),
    })),
  )
  eleventy.addGlobalData(
    'llms',
    readFileSync('llms.txt', 'utf8')
      .replaceAll(/\]\(docs\/([\w-]+)\.md\)/g, (_, name) => `](${SITE}${docUrl(name)})`)
      .replaceAll('](skills/', '](https://github.com/piccolecose/ossia/blob/main/skills/'),
  )
  eleventy.addGlobalData('hasVideo', existsSync('site/media/ossia-launch.mp4'))
  eleventy.addGlobalData('report', sampleReport)
  eleventy.addGlobalData('dashboard', renderDashboard)
  eleventy.addGlobalData('visitors', visitors)

  eleventy.addPlugin(IdAttributePlugin)
  eleventy.addPassthroughCopy({
    'site/site.css': 'site.css',
    'site/fonts': 'fonts',
    'site/site.js': 'site.js',
    'site/og.png': 'og.png',
    'site/texture.jpg': 'texture.jpg',
    'site/media': 'media',
    'site/_headers': '_headers',
    'docs/images': 'images',
    'docs/public/logo.svg': 'logo.svg',
  })
  eleventy.addWatchTarget('docs/')
}

export const config = {
  dir: { input: 'site', includes: '_includes', output: 'site/_site' },
  templateFormats: ['njk', 'md'],
  // The guides hold code with double braces in it.
  markdownTemplateEngine: false,
}
