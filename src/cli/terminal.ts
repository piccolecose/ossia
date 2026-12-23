import { stripVTControlCharacters, styleText } from 'node:util'

type Style = Parameters<typeof styleText>[0]
type Stream = NodeJS.WriteStream

/** `styleText` leaves the text alone when the output is not a terminal, or `NO_COLOR` is set. */
const style =
  (format: Style) =>
  (text: string, stream: Stream = process.stdout) =>
    styleText(format, text, { stream })

export const bold = style('bold')
export const dim = style('dim')
export const accent = style('cyan')
export const good = style('green')
export const bad = style('red')
export const caution = style('yellow')
export const variantStyle = { A: style('blue'), B: style('magenta') }

export const tick = () => good('✓')
export const cross = (stream?: Stream) => bad('✗', stream)

/** Colour the parts in backticks. Without colour, keep the backticks. */
export function prose(text: string, stream?: Stream): string {
  return text.replaceAll(/`([^`]+)`/g, (quoted, code: string) => {
    const coloured = accent(code, stream)
    return coloured === code ? quoted : coloured
  })
}

export const indent = (block: string) => block.replaceAll(/^(?=.)/gm, '  ')

/** Line columns up. The first is always on the left. */
export function table(rows: string[][], align: 'left' | 'right' = 'left'): string {
  const width = (cell = '') => stripVTControlCharacters(cell).length
  const widths = rows[0]?.map((_, i) => Math.max(...rows.map((row) => width(row[i])))) ?? []
  const line = (row: string[]) =>
    row.map((cell, i) => {
      const space = ' '.repeat((widths[i] ?? 0) - width(cell))
      return i === 0 || align === 'left' ? cell + space : space + cell
    })
  return rows.map((row) => line(row).join('   ').trimEnd()).join('\n')
}

/** Say what is happening while someone waits, then clear it. */
export function whileShowing<T>(text: string, work: () => T): T {
  const { stderr } = process
  if (stderr.isTTY) stderr.write(dim(`${text}…`, stderr))
  const clear = () => {
    if (stderr.isTTY) stderr.write('\r\u001B[2K')
  }
  try {
    const result = work()
    if (result instanceof Promise) void result.finally(clear).catch(() => {})
    else clear()
    return result
  } catch (error) {
    clear()
    throw error
  }
}
