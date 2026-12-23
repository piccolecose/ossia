import type { Report } from '../core/report.ts'
import { Problem } from '../generate/problem.ts'
import { MIN_TOKEN } from '../server/handler.ts'

/** Read results from a deployed app, for people who cannot reach its database. */
export async function fetchReports(
  site: string,
  token: string | undefined,
  { id, version }: { id?: string; version?: number },
): Promise<Report[]> {
  if (!URL.canParse(site)) {
    throw new Problem(`${site} is not a web address`, 'Try `--url https://example.com`.')
  }
  const url = new URL(`${site.replace(/\/$/, '')}/api/ossia`)
  if (url.protocol !== 'https:' && !['localhost', '127.0.0.1'].includes(url.hostname)) {
    throw new Problem('The token would be sent without encryption', 'Use an https:// address.')
  }
  if (!token) {
    throw new Problem('OSSIA_TOKEN is not set', 'Use the same value here and where the app runs.')
  }
  if (token.length < MIN_TOKEN) {
    throw new Problem(
      `OSSIA_TOKEN needs at least ${MIN_TOKEN} characters`,
      'Make one with `openssl rand -hex 32`.',
    )
  }
  if (id) url.searchParams.set('test', id)
  if (version) url.searchParams.set('version', String(version))

  const headers = { authorization: `Bearer ${token}` }
  const response = await fetch(url, { headers, redirect: 'manual' }).catch(() => {
    throw new Problem(`${url.host} did not answer`, 'Check the address, and that the app is running.')
  })
  if (response.ok) {
    const reports: unknown = await response.json().catch(() => undefined)
    if (Array.isArray(reports)) return reports as Report[]
  }
  if (response.status === 401) {
    throw new Problem(
      'The site did not accept OSSIA_TOKEN',
      'Use the same value here and where the app runs.',
    )
  }
  if (response.status === 503) {
    throw new Problem('The site could not read its database', 'Its server log says why.')
  }
  const location = response.headers.get('location')
  if (location) {
    throw new Problem(
      `${url.origin} redirects to ${new URL(location, url).origin}`,
      'Pass that address instead.',
    )
  }
  throw new Problem(
    `${url.origin}${url.pathname} did not send results (status ${response.status})`,
    'Check the address, and that the deployed events route exports GET.',
  )
}
