import type { FactorySettings } from '@dltech/atlas-core'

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

export interface FactoryTx {
  readFactoryProject(projectId: string): Promise<FactoryProjectRow | undefined>
  lockFactoryProject(projectId: string): Promise<FactoryProjectRow | undefined>
  writeFactoryProject(write: FactoryProjectWrite): Promise<void>
  listProjectRoutines(projectId: string): Promise<RoutineRow[]>
  latestRoutineRun(routineId: string): Promise<RoutineRunRow | undefined>
  readAccessNames(scope: { userId: string; projectId: string }): Promise<string[]>
  readUserSetting(params: { userId: string; key: string }): Promise<string | undefined>
}
