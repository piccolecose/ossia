import { Problem } from '../generate/problem.ts'

const CODES: Record<string, [message: string, fix: string]> = {}
const explains = (codes: string[], message: string, fix: string) => {
  for (const code of codes) CODES[code] = [message, fix]
}
explains(
  ['ECONNREFUSED', 'ECONNRESET', 'ENOTFOUND', 'EAI_AGAIN', 'ETIMEDOUT', 'CONNECT_TIMEOUT'],
  'The database did not answer',
  'Check that it is running, and that the address is right.',
)
explains(
  ['28P01', '28000', 'ER_ACCESS_DENIED_ERROR'],
  'The database refused the user or password',
  'Check the address.',
)
explains(['3D000', 'ER_BAD_DB_ERROR'], 'There is no database with that name', 'Check the end of the address.')

/** Say what went wrong and what to do, for errors that ossia did not raise itself. */
export function explain(error: unknown): { message: string; fix?: string } {
  if (error instanceof Problem) return error
  if (isMissingTable(error)) {
    return {
      message: 'This database has no ossia tables',
      fix: 'Run your migrations. `npx ossia doctor` checks the rest of the setup.',
    }
  }
  const known = CODES[codeOf(error)]
  if (known) return { message: known[0], fix: known[1] }
  return { message: (error as Error).message || String(error) }
}

export const isMissingTable = (error: unknown) =>
  ['42P01', 'ER_NO_SUCH_TABLE'].includes(codeOf(error)) || String(error).includes('no such table')

const codeOf = (error: unknown) => String((error as { code?: unknown } | undefined)?.code)

/** Suggest what someone probably meant to type, or fall back to other advice. */
export function didYouMean(given: string, known: string[], otherwise: string): string {
  const [best] = known
    .map((name) => ({ name, typos: distance(given, name) }))
    .filter(({ typos }) => typos <= Math.ceil(given.length / 3))
    .toSorted((a, b) => a.typos - b.typos)
  return best ? `Did you mean \`${best.name}\`?` : otherwise
}

/** How many letters to add, remove or change to turn one word into the other. */
function distance(from: string, to: string): number {
  let row = Array.from({ length: to.length + 1 }, (_, i) => i)
  for (const [i, letter] of from.split('').entries()) {
    const next = [i + 1]
    for (const [j, other] of to.split('').entries()) {
      const swap = (row[j] ?? 0) + (letter === other ? 0 : 1)
      next.push(Math.min(swap, (row[j + 1] ?? 0) + 1, (next[j] ?? 0) + 1))
    }
    row = next
  }
  return row.at(-1) ?? 0
}
