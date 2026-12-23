import type { Project } from '../core/config.ts'
import { buildReport, type Report } from '../core/report.ts'
import type { Store, StoredRun } from './store.ts'

/** The latest version of each test unless told otherwise, newest first. */
export async function readReports(
  store: Store,
  project: Project,
  filter: { id?: string; version?: number } = {},
): Promise<Report[]> {
  const runs = await store.readRuns(filter.id ? 'where id = ?' : '', filter.id ? [filter.id] : [])
  const latest = new Map<string, StoredRun>()
  for (const run of runs) {
    if (filter.version !== undefined && run.version !== filter.version) continue
    if (run.version > (latest.get(run.id)?.version ?? 0)) latest.set(run.id, run)
  }

  const now = Date.now()
  return Promise.all(
    [...latest.values()].map(async (run) => {
      const last = project.finished.get(run.id)
      const kept = last?.version === run.version ? last.kept : null
      const report = buildReport(run, await store.count(run), project.confidence, now, kept)
      const test = project.tests.find((each) => each.id === run.id && each.version === run.version)
      const settings = ['goal', 'unit', 'days', 'window'] as const
      const changed = test ? settings.filter((name) => test[name] !== run[name]) : []
      if (changed.length > 0) {
        report.warnings.push(
          `${changed.join(' and ')} changed after version ${run.version} started, and had no effect. Raise "version" to start again.`,
        )
      }
      return report
    }),
  )
}
