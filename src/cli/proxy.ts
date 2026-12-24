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
  if (!reaches(source, '/api/ossia')) {
    return `The matcher leaves out /api/ossia. This one works: ${MATCHER}`
  }
  return undefined
}

/** Whether the proxy's matcher includes a path. True when there is no matcher. */
export function reaches(source: string, path: string): boolean {
  const declarations = parseSource(source).program.body.flatMap((node) =>
    node.type === 'ExportNamedDeclaration' && node.declaration?.type === 'VariableDeclaration'
      ? [node.declaration]
      : [],
  )
  const matchers = readMatchers(declarations)
  return matchers.length === 0 || matchers.some((matcher) => covers(matcher, path))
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

/**
 * Hand the function Next.js runs to ossiaProxy, keeping its export, so tests that import it still work.
 * Returns undefined for shapes it cannot follow, such as `export { handler as proxy }`.
 */
export function wrapProxy(source: string, config: string): string | undefined {
  const { body } = parseSource(source).program
  const edit = (start: number | null | undefined, end: number | null | undefined, text: string) =>
    `${source.slice(0, start ?? 0)}${text}${source.slice(end ?? 0)}`
  const named = (name: string) =>
    body.find((node) => {
      const declaration = node.type === 'ExportNamedDeclaration' ? node.declaration : undefined
      if (declaration?.type === 'FunctionDeclaration') return declaration.id?.name === name
      return (
        declaration?.type === 'VariableDeclaration' &&
        declaration.declarations.some(({ id }) => id.type === 'Identifier' && id.name === name)
      )
    })

  let wrapped: string
  let exported: string
  const own = named('proxy')
  const fallback = body.find((node) => node.type === 'ExportDefaultDeclaration')
  if (own?.type === 'ExportNamedDeclaration' && own.declaration) {
    const text = source.slice(own.declaration.start ?? 0, own.end ?? 0).replace(/\bproxy\b/, 'appProxy')
    wrapped = edit(own.start, own.end, text)
    exported = 'export const proxy ='
  } else if (fallback?.type === 'ExportDefaultDeclaration') {
    const { declaration } = fallback
    const text = source.slice(declaration.start ?? 0, fallback.end ?? 0)
    wrapped = edit(
      fallback.start,
      fallback.end,
      declaration.type === 'FunctionDeclaration'
        ? text.replace(/^(async\s+)?function\s*\*?\s*\w*\s*\(/, '$1function appProxy(')
        : `const appProxy = ${text}`,
    )
    exported = 'export default'
  } else {
    return undefined
  }

  const lastImport = body.findLast((node) => node.type === 'ImportDeclaration')
  const at = lastImport?.end ?? 0
  const imports = `import { ossiaProxy } from '@piccolecose/ossia/proxy'\nimport ossiaConfig from '${config}'`
  const withImports = lastImport
    ? `${wrapped.slice(0, at)}\n${imports}${wrapped.slice(at)}`
    : `${imports}\n\n${wrapped}`
  return `${withImports.trimEnd()}\n\n${exported} ossiaProxy(ossiaConfig, { proxy: appProxy })\n`
}
