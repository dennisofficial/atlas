import type { BacklogItem, FactorySettings } from '@dltech/atlas-core'

import type { RoutineRow, RoutineRunRow } from './routine-rows'

export type FactoryProjectRow = {
  projectId: string
  name: string
  ownerUserId: string
  repos: string[]
  backlogLimit: number | null
  factory: FactorySettings | null
}

export type FactoryProjectWrite = {
  projectId: string
  factory: FactorySettings
  backlogLimit: number | null
}

export type FactoryBacklogCounts = { shipped: number; inReview: number; decisions: number }

export interface FactoryTx {
  readFactoryProject(projectId: string): Promise<FactoryProjectRow | undefined>
  readOwnedFactoryProjects(userId: string): Promise<FactoryProjectRow[]>
  lockFactoryProject(projectId: string): Promise<FactoryProjectRow | undefined>
  writeFactoryProject(write: FactoryProjectWrite): Promise<void>
  listProjectRoutines(projectId: string): Promise<RoutineRow[]>
  listFactoryRoutines(projectIds: readonly string[]): Promise<RoutineRow[]>
  latestRoutineRuns(routineIds: readonly string[]): Promise<RoutineRunRow[]>
  readMainThreads(sessionIds: readonly string[]): Promise<ReadonlyMap<string, string>>
  factoryBacklogCounts(params: {
    projectIds: readonly string[]
    shippedSince: string
  }): Promise<ReadonlyMap<string, FactoryBacklogCounts>>
  oldestBacklogDecisions(params: {
    projectIds: readonly string[]
    limit: number
  }): Promise<BacklogItem[]>
  readAccessNames(scope: { userId: string; projectId: string }): Promise<string[]>
  readUserSetting(params: { userId: string; key: string }): Promise<string | undefined>
}
