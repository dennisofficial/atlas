import { moveProjectId } from '@dltech/atlas-client/stream'

export interface ISpring {
  damping: number
  stiffness: number
  mass: number
}

export const REORDER_ROW_HEIGHT = 56
export const LIFT_AFTER_MS = 220
export const PRESSED_SCALE = 0.94
export const PRESS_SPRING: ISpring = { damping: 37, stiffness: 420, mass: 1 }
export const RELEASE_SPRING: ISpring = { damping: 25, stiffness: 420, mass: 1 }
export const SHIFT_SPRING: ISpring = { damping: 40, stiffness: 420, mass: 1 }

export const dampingRatioOf = (spring: ISpring): number =>
  spring.damping / (2 * Math.sqrt(spring.stiffness * spring.mass))

export const dropIndexOf = ({
  from,
  translationY,
  rowHeight,
  count,
}: {
  from: number
  translationY: number
  rowHeight: number
  count: number
}): number => {
  'worklet'
  const target = from + Math.round(translationY / rowHeight)
  return Math.min(Math.max(target, 0), Math.max(count - 1, 0))
}

export const movedPositionsOf = ({
  positions,
  id,
  to,
}: {
  positions: Readonly<Record<string, number>>
  id: string
  to: number
}): Record<string, number> => {
  'worklet'
  const ordered = Object.keys(positions)
    .filter((key) => key !== id)
    .sort((left, right) => (positions[left] ?? 0) - (positions[right] ?? 0))
  const at = Math.min(Math.max(to, 0), ordered.length)
  const next = [...ordered.slice(0, at), id, ...ordered.slice(at)]
  const moved: Record<string, number> = {}
  next.forEach((key, index) => {
    moved[key] = index
  })
  return moved
}

export const positionsOf = (ids: readonly string[]): Record<string, number> =>
  Object.fromEntries(ids.map((id, index) => [id, index]))

export const orderedProjectsOf = <Item extends { id: string }>({
  projects,
  order,
}: {
  projects: readonly Item[]
  order: readonly string[] | null
}): Item[] => {
  if (order === null) return [...projects]
  const byId = new Map(projects.map((project) => [project.id, project]))
  const known = order.flatMap((id) => {
    const project = byId.get(id)
    return project === undefined ? [] : [project]
  })
  const placed = new Set(order)
  return [...known, ...projects.filter((project) => !placed.has(project.id))]
}

export interface IProjectMove {
  ids: string[]
  projectId: string
  beforeProjectId: string | null
}

export const projectMoveOf = ({
  ids,
  from,
  to,
}: {
  ids: readonly string[]
  from: number
  to: number
}): IProjectMove | null => {
  const projectId = ids[from]
  if (projectId === undefined || from === to) return null
  const rest = ids.filter((id) => id !== projectId)
  const beforeProjectId = rest[to] ?? null
  return { ids: moveProjectId({ ids, projectId, beforeProjectId }), projectId, beforeProjectId }
}
