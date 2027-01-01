import type { FactoryProjectRow, FactoryTx } from '../../factory-port'
import { userRoutinesIn } from './memory-routines'
import type { State } from './memory-state'

export const userSettingKey = (params: { userId: string; key: string }): string =>
  `${params.userId} ${params.key}`

const projectRowIn = (state: State, projectId: string): FactoryProjectRow | undefined => {
  const project = state.projects.get(projectId)
  if (project === undefined) return undefined
  return {
    projectId,
    name: project.name,
    ownerUserId: project.ownerUserId,
    repos: [...(project.repos ?? [])],
    backlogLimit: project.backlogLimit ?? null,
    factory: project.factory ?? null,
  }
}

export const factoryTxOf = ({ state }: { state: State }): FactoryTx => ({
  async readFactoryProject(projectId) {
    return projectRowIn(state, projectId)
  },
  async lockFactoryProject(projectId) {
    return projectRowIn(state, projectId)
  },
  async writeFactoryProject({ projectId, factory, backlogLimit }) {
    const project = state.projects.get(projectId)
    if (project === undefined) return
    state.projects.set(projectId, {
      ...project,
      factory,
      backlogLimit: backlogLimit ?? undefined,
    })
  },
  async listProjectRoutines(projectId) {
    const owner = state.projects.get(projectId)?.ownerUserId
    if (owner === undefined) return []
    return userRoutinesIn({ state, userId: owner, projectId })
  },
  async latestRoutineRun(routineId) {
    const runs = state.routineRuns
      .filter(
        (run) =>
          run.routineId === routineId && (run.outcome === 'started' || run.outcome === 'failed'),
      )
      .toSorted((left, right) => right.at.localeCompare(left.at) || right.id.localeCompare(left.id))
    const [run] = runs
    if (run === undefined) return undefined
    return { ...run, reason: run.reason ?? null, sessionId: run.sessionId ?? null }
  },
  async readAccessNames({ projectId }) {
    return [...(state.accessNames.get(projectId) ?? [])]
  },
  async readUserSetting(params) {
    return state.userSettings.get(userSettingKey(params))
  },
})
