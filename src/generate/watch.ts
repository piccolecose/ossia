import { type FSWatcher, watch } from 'node:fs'
import { Problem } from './problem.ts'
import { findRoot, generate, listFolders, type Outcome } from './project.ts'

/** Regenerate after changes, waiting a moment for a rename or save to settle. */
export function watchProject(cwd: string, log: (message: string) => void): () => void {
  const root = findRoot(cwd)
  const watchers = new Map<string, FSWatcher>()
  let timer: NodeJS.Timeout | undefined
  let reported = ''

  const run = () => {
    const { changed, problems } = attempt(root)
    if (changed.length > 0) log(`Updated ${changed.join(', ')}`)
    const text = problems.map(({ message, fix }) => `${message}. ${fix}`).join('\n')
    if (text && text !== reported) log(text)
    reported = text
    watchFolders()
  }

  // Watching folder by folder leaves out node_modules, which `recursive` cannot do.
  const watchFolders = () => {
    const folders = new Set(listFolders(root))
    for (const [folder, watcher] of watchers) {
      if (folders.has(folder)) continue
      watcher.close()
      watchers.delete(folder)
    }
    for (const folder of folders) {
      if (watchers.has(folder)) continue
      const watcher = watch(folder, () => {
        clearTimeout(timer)
        timer = setTimeout(run, 150)
      })
      watcher.on('error', () => watcher.close())
      watchers.set(folder, watcher)
    }
  }

  run()
  return () => {
    clearTimeout(timer)
    for (const watcher of watchers.values()) watcher.close()
  }
}

function attempt(root: string): Outcome {
  try {
    return generate(root, { write: true })
  } catch (error) {
    if (error instanceof Problem) return { changed: [], problems: [error] }
    throw error
  }
}
