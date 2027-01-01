import type { FactoryProjectRow, FactoryTx } from '../../factory-port'
import { factoryReadsOf } from './memory-factory-reads'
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
  ...factoryReadsOf(state),
  async readFactoryProject(projectId) {
    return projectRowIn(state, projectId)
  },
  async readOwnedFactoryProjects(userId) {
    return [...state.projects.keys()]
      .flatMap((projectId) => projectRowIn(state, projectId) ?? [])
      .filter((project) => project.ownerUserId === userId)
      .toSorted((left, right) => left.name.localeCompare(right.name))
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
  async readAccessNames({ projectId }) {
    return [...(state.accessNames.get(projectId) ?? [])]
  },
  async readUserSetting(params) {
    return state.userSettings.get(userSettingKey(params))
  },
})
