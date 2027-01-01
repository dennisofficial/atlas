import type { EKpiBetter } from '@dltech/atlas-core'

export type RoutineKpiRow = {
  id: string
  routineId: string
  key: string
  label: string
  unit: string
  better: EKpiBetter
  target: number | null
  createdAt: string
  updatedAt: string
}

export type RoutineKpiPointRow = {
  id: string
  kpiId: string
  sessionId: string | null
  value: number
  at: string
}

export type RoutineKpiRecordedRow = RoutineKpiPointRow & { sessionId: string }

export interface RoutineKpiTx {
  listRoutineKpis(routineIds: readonly string[]): Promise<RoutineKpiRow[]>
  insertRoutineKpi(row: RoutineKpiRow): Promise<void>
  updateRoutineKpi(row: RoutineKpiRow): Promise<void>
  deleteRoutineKpi(kpiId: string): Promise<void>
  upsertRoutineKpiPoint(point: RoutineKpiRecordedRow): Promise<void>
  insertRoutineKpiPoints(points: readonly RoutineKpiPointRow[]): Promise<void>
  newestRoutineKpiPoints(params: {
    kpiIds: readonly string[]
    limit: number
  }): Promise<RoutineKpiPointRow[]>
  announceRoutines(change: { userId: string; projectId: string }): Promise<void>
}
