import { isScript, type ShapeContext, shapeOf } from './module-shape'
import { EVERY_NAME, type Request } from './request'

interface StarIndex {
  byName: Map<string, string[]>
  open: string[]
}

const exportNames = new Map<string, ReadonlySet<string> | undefined>()
const starIndexes = new Map<string, StarIndex>()

function exportNamesOf(params: { file: string; context: ShapeContext; visiting: Set<string> }): {
  names: ReadonlySet<string> | undefined
  cut: boolean
} {
  const { file, context, visiting } = params
  if (exportNames.has(file)) return { names: exportNames.get(file), cut: false }
  if (!isScript(file) || !context.isPure(file)) return { names: undefined, cut: false }
  const shape = shapeOf({ file, context })
  if (shape.failure) return { names: undefined, cut: false }
  const names = new Set(shape.exports)
  let cut = false
  visiting.add(file)
  for (const star of shape.stars) {
    if (visiting.has(star)) {
      cut = true
      continue
    }
    const inner = exportNamesOf({ file: star, context, visiting })
    cut ||= inner.cut
    if (inner.names === undefined) {
      visiting.delete(file)
      return { names: undefined, cut }
    }
    for (const name of inner.names) if (name !== 'default') names.add(name)
  }
  visiting.delete(file)
  if (!cut) exportNames.set(file, names)
  return { names, cut }
}

export function starIndexOf(params: { file: string; stars: string[]; context: ShapeContext }) {
  const { file, stars, context } = params
  const known = starIndexes.get(file)
  if (known) return known
  const index: StarIndex = { byName: new Map(), open: [] }
  for (const star of stars) {
    const offered = exportNamesOf({ file: star, context, visiting: new Set([file]) }).names
    if (offered === undefined) {
      index.open.push(star)
      continue
    }
    for (const name of offered) index.byName.set(name, [...(index.byName.get(name) ?? []), star])
  }
  starIndexes.set(file, index)
  return index
}

export function starEdges(params: {
  file: string
  request: Request
  context: ShapeContext
}): (readonly [string, Request])[] {
  const { file, request, context } = params
  const shape = shapeOf({ file, context })
  if (shape.stars.length === 0) return []
  const everyStar = () => shape.stars.map((star) => [star, EVERY_NAME] as const)
  if (request === EVERY_NAME) return everyStar()
  const index = starIndexOf({ file, stars: shape.stars, context })
  const routed = new Map<string, Set<string>>()
  for (const name of request) {
    if (name === 'default' || shape.exports.has(name)) continue
    const targets = [...(index.byName.get(name) ?? []), ...index.open]
    if (targets.length === 0) return everyStar()
    for (const star of targets) routed.set(star, (routed.get(star) ?? new Set()).add(name))
  }
  return [...routed]
}
