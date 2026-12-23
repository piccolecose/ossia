import { parse } from '@babel/parser'
import type {
  CallExpression,
  Declaration,
  Expression,
  File,
  Identifier,
  Node,
  StringLiteral,
} from '@babel/types'
import { Problem } from './problem.ts'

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
  const settings = new Set<string>()
  for (const node of body) {
    const declaration = node.type === 'ExportNamedDeclaration' ? node.declaration : node
    for (const [name, value] of declared(declaration)) locals.set(name, value)
  }

  const add = (name: string, value: Declaration | undefined) => {
    if (name === 'default') found.default = true
    else if (value && isType(value)) found.types.push(name)
    else if (value && isComponent(name, value)) found.components.push(name)
    else found.values.push(name)
  }

  for (const node of body) {
    if (node.type === 'ExportDefaultDeclaration') found.default = true
    if (node.type === 'ExportAllDeclaration') found.stars.push(node.source.value)
    if (node.type !== 'ExportNamedDeclaration') continue
    if (
      node.declaration?.type === 'VariableDeclaration' &&
      node.declaration.declarations.some((each) => each.id.type !== 'Identifier')
    ) {
      throw new Problem('ossia cannot follow a destructured export', 'Export each name on its own.')
    }
    for (const [name, value] of declared(node.declaration)) {
      if (ROUTE_SETTINGS.has(name)) settings.add(source.slice(node.start ?? 0, node.end ?? 0))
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
  found.settings = [...settings]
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
    case 'TSModuleDeclaration':
      return node.id?.type === 'Identifier' ? [[node.id.name, node]] : []
    default:
      return []
  }
}

const isType = (node: Declaration) =>
  node.type === 'TSInterfaceDeclaration' || node.type === 'TSTypeAliasDeclaration'

function isComponent(name: string, node: Declaration): boolean {
  if (!/^[A-Z]/.test(name)) return false
  if (node.type === 'FunctionDeclaration' || node.type === 'ClassDeclaration') return true
  const value = node.type === 'VariableDeclaration' ? node.declarations[0]?.init : undefined
  // `CONFIG = load()` is a constant, but `CTA = memo(...)` is a component.
  const constant = /^[A-Z0-9_]+$/.test(name) && value?.type === 'CallExpression' && !wrapsComponent(value)
  return !constant && returnsComponent(value)
}

/** The last part of what is being called, so `React.memo(...)` gives `memo`. */
function calleeName({ callee }: CallExpression): string | undefined {
  const name = callee.type === 'MemberExpression' ? callee.property : callee
  return name.type === 'Identifier' ? name.name : undefined
}

const wrapsComponent = (call: CallExpression) =>
  ['memo', 'forwardRef', 'lazy', 'dynamic'].includes(calleeName(call) ?? '')

/** Functions, and calls such as `memo(...)`, `dynamic(...)` and styled templates. */
function returnsComponent(value: Expression | null | undefined): boolean {
  if (value?.type === 'TSAsExpression' || value?.type === 'TSSatisfiesExpression') {
    return returnsComponent(value.expression)
  }
  if (value?.type === 'CallExpression') {
    return calleeName(value) !== 'createContext'
  }
  return [
    'ArrowFunctionExpression',
    'FunctionExpression',
    'ClassExpression',
    'TaggedTemplateExpression',
  ].includes(value?.type ?? '')
}
