import type { NextConfig } from 'next'
import { findRoot, generate } from './generate/project.ts'
import { watchProject } from './generate/watch.ts'

type ConfigFunction = (
  phase: string,
  context: { defaultConfig: NextConfig },
) => NextConfig | Promise<NextConfig>

/** Keep generated files current while you work, and stop a build that would ship stale ones. */
export function withOssia(config: NextConfig | ConfigFunction = {}): ConfigFunction {
  return async (phase, context) => {
    const next = typeof config === 'function' ? await config(phase, context) : config
    if (phase === 'phase-development-server') startWatching()
    if (phase === 'phase-production-build') checkFresh()
    return {
      ...next,
      env: {
        ...next.env,
        OSSIA_ENDPOINT: `${next.basePath ?? ''}/api/ossia`,
        ...(next.cacheComponents ? { OSSIA_SUSPENSE: '1' } : {}),
      },
    }
  }
}

function checkFresh() {
  const { changed, problems } = generate(findRoot(process.cwd()), { write: false })
  const [problem] = problems
  if (problem) throw new Error(`[ossia] ${problem.message}. ${problem.fix}`)
  if (changed.length > 0) {
    throw new Error(
      `[ossia] Out of date: ${changed.join(', ')}. Run \`npx ossia generate\` and commit the result.`,
    )
  }
}

let watching = false

function startWatching() {
  if (watching) return
  watching = true
  const stop = watchProject(findRoot(process.cwd()), (message) => console.log(`[ossia] ${message}`))
  process.once('exit', stop)
}
