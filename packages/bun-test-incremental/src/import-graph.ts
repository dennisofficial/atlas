import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { starEdges } from './export-names'
import { isScript, type Edge, type ModuleShape, type ShapeContext, shapeOf } from './module-shape'
import { Demand, EVERY_NAME, type Request } from './request'

export { isScript, loaderFor } from './module-shape'

const readFile = readFileSync
const packagePurity = new Map<string, boolean | undefined>()
const filePurity = new Map<string, boolean>()
const NO_NAMES: ReadonlySet<string> = new Set()

export interface TracedImports {
  files: string[]
  slices: Map<string, ReadonlySet<string>>
  failure: string | undefined
}

const isMissing = (error: unknown) =>
  error instanceof Error && 'code' in error && error.code === 'ENOENT'

function manifestPurity(dir: string) {
  if (packagePurity.has(dir)) return packagePurity.get(dir)
  let purity: boolean | undefined
  try {
    const manifest: unknown = JSON.parse(readFile(join(dir, 'package.json'), 'utf8'))
    purity =
      typeof manifest === 'object' &&
      manifest !== null &&
      'sideEffects' in manifest &&
      manifest.sideEffects === false
  } catch (error) {
    purity = isMissing(error) ? undefined : false
  }
  packagePurity.set(dir, purity)
  return purity
}

function purityOf(repoRoot: string) {
  const lookup = (path: string) => {
    for (let dir = dirname(path); dir.startsWith(repoRoot); dir = dirname(dir)) {
      const purity = manifestPurity(dir)
      if (purity !== undefined) return purity
      if (dir === repoRoot) return false
    }
    return false
  }
  return (path: string) => {
    let purity = filePurity.get(path)
    if (purity === undefined) {
      purity = lookup(path)
      filePurity.set(path, purity)
    }
    return purity
  }
}

function exportEdges(params: {
  file: string
  shape: ModuleShape
  request: Request
  context: ShapeContext
}): Edge[] {
  const { shape, request } = params
  const routed =
    request === EVERY_NAME
      ? [...shape.routes.values()].flat()
      : [...request].flatMap((name) => shape.routes.get(name) ?? [])
  return [...routed, ...starEdges(params)]
}

function exportTargets(shape: ModuleShape): Edge[] {
  const targets = [...shape.routes.values()].flat().map(([target]) => target)
  return [...targets, ...shape.stars].map((target) => [target, NO_NAMES] as const)
}

export function shapeContext(repoRoot: string): ShapeContext {
  return { repoRoot, isPure: purityOf(repoRoot) }
}

function reExports(shape: ModuleShape) {
  return shape.routes.size > 0 || shape.stars.length > 0
}

function slicesOf(params: { entry: string; demand: Demand; context: ShapeContext }) {
  const { entry, demand, context } = params
  const slices = new Map<string, ReadonlySet<string>>()
  for (const file of demand.files()) {
    const names = demand.namesOf(file)
    if (file === entry || names === undefined || names === EVERY_NAME) continue
    if (!isScript(file) || !context.isPure(file)) continue
    const shape = shapeOf({ file, context })
    if (shape.failure === undefined && reExports(shape)) slices.set(file, names)
  }
  return slices
}

export function traceImports(params: { entry: string; repoRoot: string }): TracedImports {
  const { entry, repoRoot } = params
  const context = shapeContext(repoRoot)
  const demand = new Demand()
  const visited = new Set<string>()
  const queue: string[] = []
  const follow = ([file, names]: Edge) => {
    const wanted = context.isPure(file) ? names : EVERY_NAME
    if (demand.add({ file, names: wanted })) queue.push(file)
  }
  let failure: string | undefined
  follow([entry, EVERY_NAME])
  for (let file = queue.pop(); file !== undefined; file = queue.pop()) {
    const added = demand.take(file)
    if (added === undefined || !isScript(file)) continue
    const shape = shapeOf({ file, context })
    failure ??= shape.failure
    if (!visited.has(file)) {
      visited.add(file)
      for (const edge of shape.imports) follow(edge)
      for (const edge of exportTargets(shape)) follow(edge)
    }
    for (const edge of exportEdges({ file, shape, request: added, context })) follow(edge)
  }
  return { files: demand.files(), slices: slicesOf({ entry, demand, context }), failure }
}
