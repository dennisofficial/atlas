import { moveProjectId } from '@dltech/atlas-client/stream'

import type { SessionProject } from './session-groups'

export enum EProjectStep {
  Up = 'up',
  Down = 'down',
}

export type ProjectMove = { projectId: string; beforeProjectId: string | null }

export const projectStepOf = (key: { name: string; shift: boolean }): EProjectStep | null => {
  if (!key.shift) return null
  if (key.name === 'up') return EProjectStep.Up
  if (key.name === 'down') return EProjectStep.Down
  return null
}

export const projectMoveOf = (args: {
  projectIds: readonly string[]
  shownProjectIds: readonly string[]
  projectId: string
  step: EProjectStep
}): ProjectMove | null => {
  const at = args.shownProjectIds.indexOf(args.projectId)
  if (at === -1) return null

  if (args.step === EProjectStep.Up) {
    const previous = args.shownProjectIds[at - 1]
    return previous === undefined ? null : { projectId: args.projectId, beforeProjectId: previous }
  }

  const next = args.shownProjectIds[at + 1]
  if (next === undefined) return null
  const nextAt = args.projectIds.indexOf(next)
  if (nextAt === -1) return null
  return { projectId: args.projectId, beforeProjectId: args.projectIds[nextAt + 1] ?? null }
}

export const reorderedProjects = <Project extends SessionProject>(args: {
  projects: readonly Project[]
  move: ProjectMove
}): readonly Project[] => {
  const byId = new Map(args.projects.map((project) => [project.id, project]))
  return moveProjectId({ ids: args.projects.map((project) => project.id), ...args.move }).flatMap(
    (id) => {
      const project = byId.get(id)
      return project === undefined ? [] : [project]
    },
  )
}
