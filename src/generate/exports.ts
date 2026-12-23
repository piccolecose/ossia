import { parse } from '@babel/parser'
import type { Declaration, Expression, File, Identifier, Node, StringLiteral } from '@babel/types'

export interface Exports {
  /** Whether there is a default export. */
  default: boolean
  /** Named exports that look like React components. */
  components: string[]
  /** Other named values, such as constants and `metadata`. */
  values: string[]
  types: string[]
  /** Route settings, which Next.js needs to read as literals from the page itself. */
  settings: string[]
  /** Modules named in `export * from`. */
  stars: string[]
}

const ROUTE_SETTINGS = new Set([
  'dynamic',
  'dynamicParams',
  'fetchCache',
  'instant',
  'maxDuration',
  'preferredRegion',
  'revalidate',
  'runtime',
])

export function parseSource(source: string): File {
  return parse(source, { sourceType: 'module', plugins: ['typescript', 'jsx'] })
}

/** List what a component file exports. */
export function readExports(source: string): Exports {
  const found: Exports = { default: false, components: [], values: [], types: [], settings: [], stars: [] }
  const { body } = parseSource(source).program
  const locals = new Map<string, Declaration>()
  for (const node of body) {
    const declaration = node.type === 'ExportNamedDeclaration' ? node.declaration : node
    for (const [name, value] of declared(declaration)) locals.set(name, value)
  }

  const add = (name: string, value: Declaration | undefined) => {
    if (name === 'default') found.default = true
    else if (value && isType(value)) found.types.push(name)
    else if (value && !isComponent(name, value)) found.values.push(name)
    else if (/^[A-Z]/.test(name)) found.components.push(name)
    else found.values.push(name)
  }

  for (const node of body) {
    if (node.type === 'ExportDefaultDeclaration') found.default = true
    if (node.type === 'ExportAllDeclaration') found.stars.push(node.source.value)
    if (node.type !== 'ExportNamedDeclaration') continue
    for (const [name, value] of declared(node.declaration)) {
      if (ROUTE_SETTINGS.has(name)) found.settings.push(source.slice(node.start ?? 0, node.end ?? 0))
      else add(name, value)
    }
    for (const specifier of node.specifiers) {
      const name = nameOf(specifier.exported)
      const local = specifier.type === 'ExportSpecifier' ? nameOf(specifier.local) : name
      const typeOnly =
        node.exportKind === 'type' ||
        (specifier.type === 'ExportSpecifier' && specifier.exportKind === 'type')
      if (typeOnly) found.types.push(name)
      else add(name, node.source ? undefined : locals.get(local))
    }
  }
  return found
}

const nameOf = (node: Identifier | StringLiteral) => (node.type === 'Identifier' ? node.name : node.value)

/** Names introduced by a top-level declaration. */
function declared(node: Node | null | undefined): [string, Declaration][] {
  switch (node?.type) {
    case 'VariableDeclaration':
      return node.declarations.flatMap((each) =>
        each.id.type === 'Identifier' ? [[each.id.name, { ...node, declarations: [each] }]] : [],
      )
    case 'FunctionDeclaration':
    case 'ClassDeclaration':
    case 'TSInterfaceDeclaration':
    case 'TSTypeAliasDeclaration':
    case 'TSEnumDeclaration':
      return node.id?.type === 'Identifier' ? [[node.id.name, node]] : []
    default:
      return []
  }
}

const isType = (node: Declaration) =>
  node.type === 'TSInterfaceDeclaration' || node.type === 'TSTypeAliasDeclaration'

function isComponent(name: string, node: Declaration): boolean {
  if (!/^[A-Z]/.test(name) || /^[A-Z0-9_]{2,}$/.test(name)) return false
  if (node.type === 'FunctionDeclaration' || node.type === 'ClassDeclaration') return true
  return node.type === 'VariableDeclaration' && returnsComponent(node.declarations[0]?.init)
}

/** Functions, and calls such as `memo(...)`, `dynamic(...)` and styled templates. */
function returnsComponent(value: Expression | null | undefined): boolean {
  if (value?.type === 'TSAsExpression' || value?.type === 'TSSatisfiesExpression') {
    return returnsComponent(value.expression)
  }
  if (value?.type === 'CallExpression') {
    const { callee } = value
    return !(callee.type === 'Identifier' && callee.name === 'createContext')
  }
  return [
    'ArrowFunctionExpression',
    'FunctionExpression',
    'ClassExpression',
    'TaggedTemplateExpression',
  ].includes(value?.type ?? '')
}
