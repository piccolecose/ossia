import type { Expression, ObjectProperty } from '@babel/types'
import { parseSource } from '../generate/exports.ts'

export const MATCHER = `['/', '/((?!_next/|.*\\\\..*).*)']`

/** Explain why Next.js would not run ossia from this proxy file, or return undefined if it would. */
export function findProxyProblem(source: string): string | undefined {
  if (!source.includes('ossiaProxy')) return 'Run `npx ossia init` to see how to add it.'
  const { body } = parseSource(source).program
  const named = body.flatMap((node) =>
    node.type === 'ExportNamedDeclaration' && node.declaration ? [node.declaration] : [],
  )

  for (const declaration of named) {
    const text = source.slice(declaration.start ?? 0, declaration.end ?? 0)
    if (/^(async )?(function|const) (proxy|middleware)\b/.test(text) && !text.includes('ossiaProxy')) {
      return 'Next.js runs the exported function and ignores the default export. Remove `export` from the function.'
    }
  }
  const matchers = readMatchers(named.flatMap((node) => (node.type === 'VariableDeclaration' ? node : [])))
  if (matchers.length > 0 && !matchers.some((matcher) => covers(matcher, '/api/ossia'))) {
    return `The matcher leaves out /api/ossia. This one works: ${MATCHER}`
  }
  return undefined
}

function readMatchers(declarations: { declarations: { init?: Expression | null }[] }[]): string[] {
  const property = (node: Expression | null | undefined, name: string) =>
    node?.type === 'ObjectExpression'
      ? node.properties.find(
          (each): each is ObjectProperty =>
            each.type === 'ObjectProperty' && each.key.type === 'Identifier' && each.key.name === name,
        )?.value
      : undefined
  const read = (node: unknown): string[] => {
    const value = node as Expression | undefined
    if (value?.type === 'StringLiteral') return [value.value]
    if (value?.type === 'ArrayExpression') return value.elements.flatMap(read)
    return value?.type === 'ObjectExpression' ? read(property(value, 'source')) : []
  }
  return declarations.flatMap(({ declarations: all }) =>
    all.flatMap(({ init }) => read(property(init, 'matcher'))),
  )
}

/** A close enough reading of Next.js path patterns: groups, `:name`, `:name*` and `:name+`. */
function covers(matcher: string, path: string): boolean {
  const pattern = matcher
    .replaceAll(/\/:\w+\*/g, '(?:/.*)?')
    .replaceAll(/\/:\w+\+/g, '/.+')
    .replaceAll(/:\w+/g, '[^/]+')
  try {
    return new RegExp(`^${pattern}/?$`).test(path)
  } catch {
    return true
  }
}
