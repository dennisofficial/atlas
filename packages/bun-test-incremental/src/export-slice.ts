import { relative } from 'node:path'
import { sha256 } from './digest'
import { starIndexOf } from './export-names'
import { shapeContext } from './import-graph'
import type { ModuleShape, ShapeContext } from './module-shape'
import { shapeOf } from './module-shape'
import { EVERY_NAME, type Request } from './request'

const SEPARATOR = '#'

interface SliceScope {
  file: string
  shape: ModuleShape
  context: ShapeContext
  relative: (path: string) => string
}

export function sliceSpec(params: { path: string; names: ReadonlySet<string> }) {
  return `${params.path}${SEPARATOR}${[...params.names].sort().join(',')}`
}

export function parseSliceKey(spec: string) {
  const at = spec.lastIndexOf(SEPARATOR)
  if (at < 0) return { path: spec, names: [] }
  return {
    path: spec.slice(0, at),
    names: spec
      .slice(at + 1)
      .split(',')
      .filter(Boolean),
  }
}

const requestText = (names: Request) => (names === EVERY_NAME ? '*' : [...names].sort().join(','))

function supplierOf(params: { name: string; scope: SliceScope }) {
  const { name, scope } = params
  const { file, shape, context } = scope
  const routes = shape.routes.get(name)
  if (routes) {
    return routes
      .map(([target, names]) => `${scope.relative(target)}:${requestText(names)}`)
      .join(' ')
  }
  if (name === 'default' || shape.exports.has(name)) return 'own'
  const index = starIndexOf({ file, stars: shape.stars, context })
  const suppliers = [...(index.byName.get(name) ?? []), ...index.open]
  const candidates = suppliers.length > 0 ? suppliers : shape.stars
  return `star:${candidates.map(scope.relative).sort().join(' ')}`
}

function effectfulTargets(scope: SliceScope) {
  const { shape, context } = scope
  const routed = [...shape.routes.values()].flat().map(([target]) => target)
  return [...routed, ...shape.stars]
    .filter((target) => !context.isPure(target))
    .map(scope.relative)
    .sort()
}

export function exportSliceDigest(params: { file: string; names: string[]; repoRoot: string }) {
  const { file, names, repoRoot } = params
  const context = shapeContext(repoRoot)
  if (!context.isPure(file)) return 'side effects'
  const shape = shapeOf({ file, context })
  if (shape.failure !== undefined || shape.ownCode === undefined) return 'untraceable'
  const scope: SliceScope = { file, shape, context, relative: (path) => relative(repoRoot, path) }
  const lines = [
    `own ${shape.ownCode}`,
    `effects ${effectfulTargets(scope).join(' ')}`,
    ...[...names].sort().map((name) => `${name} ${supplierOf({ name, scope })}`),
  ]
  return sha256(lines.join('\n'))
}
