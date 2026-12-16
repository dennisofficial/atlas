import { moveProjectId } from '@dltech/atlas-core'

export type SidebarProjectMove = {
  projectId: string
  beforeProjectId: string | null
}

export const sidebarProjectMove = (args: {
  ids: readonly string[]
  projectId: string
  to: number
}): SidebarProjectMove | null => {
  const from = args.ids.indexOf(args.projectId)
  if (from === -1 || from === args.to) return null
  const rest = args.ids.filter((id) => id !== args.projectId)
  return { projectId: args.projectId, beforeProjectId: rest[args.to] ?? null }
}

export type ProjectMoveGate = {
  startMove: () => void
  settleMove: () => boolean
  requestRefresh: () => boolean
  isMoving: () => boolean
}

export const createProjectMoveGate = (): ProjectMoveGate => {
  let moving = 0
  let deferred = false
  return {
    startMove: () => {
      moving += 1
    },
    settleMove: () => {
      if (moving > 0) moving -= 1
      if (moving > 0 || !deferred) return false
      deferred = false
      return true
    },
    requestRefresh: () => {
      if (moving > 0) {
        deferred = true
        return false
      }
      return true
    },
    isMoving: () => moving > 0,
  }
}

export const reorderedProjects = <Project extends { id: string }>(args: {
  projects: readonly Project[]
  move: SidebarProjectMove
}): Project[] => {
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
