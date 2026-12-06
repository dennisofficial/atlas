import { moveProjectId } from '@dltech/atlas-client/stream'
import type { Project, ProjectMove } from '@dltech/atlas-wire/web'

export function projectMoveOf(args: {
  visibleIds: readonly string[]
  from: number
  to: number
}): ProjectMove | null {
  if (args.from === args.to) return null
  const projectId = args.visibleIds[args.from]
  if (projectId === undefined) return null
  const rest = args.visibleIds.filter((id) => id !== projectId)
  return { projectId, beforeProjectId: rest[args.to] ?? null }
}

export function reorderedProjects(args: {
  projects: readonly Project[]
  move: ProjectMove
}): Project[] {
  const byId = new Map(args.projects.map((project) => [project.id, project]))
  return moveProjectId({
    ids: args.projects.map((project) => project.id),
    projectId: args.move.projectId,
    beforeProjectId: args.move.beforeProjectId,
  }).flatMap((id) => {
    const project = byId.get(id)
    return project === undefined ? [] : [project]
  })
}
