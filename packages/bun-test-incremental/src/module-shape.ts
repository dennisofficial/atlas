import { readFileSync, realpathSync } from 'node:fs'
import { dirname, relative } from 'node:path'
import { sha256 } from './digest'
import { addNames, EVERY_NAME, type Request } from './request'

// Bun's native ESM loader has no user hook from a preload, so dependencies are
// traced statically. Dynamic `import()` with a non-literal specifier is not followed.
const SCRIPT = /\.[cm]?[jt]sx?$/
const OPAQUE = /^(node|bun):/
const IMPORT_FROM = /^import\s+([^"';]+?)\s*from\s*"([^"]+)"/gm
const EXPORT_FROM = /^export\s*(\*\s*as\s+([\w$]+)|\*|\{([^}]*)\})\s*from\s*"([^"]+)"/gm
const EXPORT_FROM_STATEMENT = new RegExp(`${EXPORT_FROM.source};?\\s*`, 'gm')
const readFile = readFileSync
const realpath = realpathSync

type Loader = 'ts' | 'tsx' | 'js' | 'jsx'

export type Edge = readonly [string, Request]

export interface ModuleShape {
  imports: Map<string, Request>
  routes: Map<string, Edge[]>
  stars: string[]
  exports: ReadonlySet<string>
  ownCode: string | undefined
  failure: string | undefined
}

export interface ShapeContext {
  repoRoot: string
  isPure: (path: string) => boolean
}

const transpilers = new Map<Loader, Bun.Transpiler>()
const shapes = new Map<string, ModuleShape>()

export const isScript = (path: string) => SCRIPT.test(path)

export function loaderFor(path: string): Loader {
  if (path.endsWith('.tsx')) return 'tsx'
  if (path.endsWith('.jsx')) return 'jsx'
  return /\.[cm]?ts$/.test(path) ? 'ts' : 'js'
}

function transpilerFor(loader: Loader) {
  let transpiler = transpilers.get(loader)
  if (!transpiler) {
    transpiler = new Bun.Transpiler({ loader })
    transpilers.set(loader, transpiler)
  }
  return transpiler
}

function isLocal(params: { path: string; repoRoot: string }) {
  const { path, repoRoot } = params
  return path.startsWith(`${repoRoot}/`) && !path.includes('/node_modules/')
}

function resolveImport(params: { specifier: string; from: string; repoRoot: string }) {
  const { specifier, from, repoRoot } = params
  if (OPAQUE.test(specifier)) return undefined
  try {
    const resolved = realpath(Bun.resolveSync(specifier, dirname(from)))
    return isLocal({ path: resolved, repoRoot }) ? resolved : undefined
  } catch {
    return undefined
  }
}

function sourceNames(list: string) {
  return list
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean)
    .map((item) => {
      const [source = item, exported = source] = item.split(/\s+as\s+/)
      return { source, exported }
    })
}

function importedNames(clause: string): Request {
  if (clause.includes('*')) return EVERY_NAME
  const [beforeBraces = '', braced = ''] = clause.split(/[{}]/)
  const names = new Set(sourceNames(braced).map(({ source }) => source))
  if (beforeBraces.replace(',', '').trim() !== '') names.add('default')
  return names
}

function emptyShape(exports: ReadonlySet<string>): ModuleShape {
  return {
    imports: new Map(),
    routes: new Map(),
    stars: [],
    exports,
    ownCode: undefined,
    failure: undefined,
  }
}

function wholeShape(targets: Iterable<string>, exports: ReadonlySet<string>) {
  const shape = emptyShape(exports)
  for (const target of targets) shape.imports.set(target, EVERY_NAME)
  return shape
}

function namedShape(params: {
  code: string
  transpiler: Bun.Transpiler
  resolve: (specifier: string) => string | undefined
  statements: Set<string>
  dynamic: Set<string>
}) {
  const { code, transpiler, resolve, statements, dynamic } = params
  const scanned = transpiler.scan(code)
  const output = transpiler.transformSync(code)
  const shape: ModuleShape = {
    ...emptyShape(new Set(scanned.exports)),
    ownCode: sha256(output.replace(EXPORT_FROM_STATEMENT, '').trim()),
  }
  const seen = new Set<string>()
  const addImport = (target: string, names: Request) =>
    shape.imports.set(target, addNames(shape.imports.get(target), names))
  for (const [, clause = '', specifier = ''] of output.matchAll(IMPORT_FROM)) {
    seen.add(specifier)
    const target = resolve(specifier)
    if (target) addImport(target, importedNames(clause))
  }
  for (const [, , namespace, list, specifier = ''] of output.matchAll(EXPORT_FROM)) {
    seen.add(specifier)
    const target = resolve(specifier)
    if (!target) continue
    const routes: { exported: string; names: Request }[] =
      namespace !== undefined
        ? [{ exported: namespace, names: EVERY_NAME }]
        : sourceNames(list ?? '').map(({ source, exported }) => ({
            exported,
            names: new Set([source]),
          }))
    if (list === undefined && namespace === undefined) shape.stars.push(target)
    for (const { exported, names } of routes) {
      shape.routes.set(exported, [...(shape.routes.get(exported) ?? []), [target, names]])
    }
  }
  const unmatched = [...statements].filter((specifier) => !seen.has(specifier))
  for (const specifier of [...dynamic, ...unmatched]) {
    const target = resolve(specifier)
    if (target) addImport(target, EVERY_NAME)
  }
  return shape
}

function scanFile(params: { file: string; context: ShapeContext }): ModuleShape {
  const { file, context } = params
  const { repoRoot } = context
  try {
    const code = readFile(file, 'utf8')
    const transpiler = transpilerFor(loaderFor(file))
    const resolved = new Map<string, string | undefined>()
    const resolve = (specifier: string) => {
      if (!resolved.has(specifier)) {
        resolved.set(specifier, resolveImport({ specifier, from: file, repoRoot }))
      }
      return resolved.get(specifier)
    }
    const statements = new Set<string>()
    const dynamic = new Set<string>()
    const targets = new Set<string>()
    for (const { path, kind } of transpiler.scanImports(code)) {
      if (kind === 'import-statement') statements.add(path)
      else dynamic.add(path)
      const target = resolve(path)
      if (target) targets.add(target)
    }
    const named = context.isPure(file) || [...targets].some(context.isPure)
    if (!named) return wholeShape(targets, new Set())
    return namedShape({ code, transpiler, resolve, statements, dynamic })
  } catch {
    return {
      ...emptyShape(new Set()),
      failure: `could not trace imports of ${relative(repoRoot, file)}`,
    }
  }
}

export function shapeOf(params: { file: string; context: ShapeContext }) {
  const known = shapes.get(params.file)
  if (known) return known
  const scanned = scanFile(params)
  shapes.set(params.file, scanned)
  return scanned
}
