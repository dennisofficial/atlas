import type { EKpiBetter, KpiPoint } from '@dltech/atlas-core'
import type { RoutineKpi } from '@dltech/atlas-protocol'

export type PodRoutineKpiTarget = { routineId?: string | undefined }

export type PodRoutineKpiDefineInput = PodRoutineKpiTarget & {
  key: string
  label: string
  unit?: string | undefined
  better: EKpiBetter
  target?: number | null | undefined
  points?: readonly KpiPoint[] | undefined
}

export type PodRoutineKpiChangeInput = PodRoutineKpiTarget & {
  key: string
  label?: string | undefined
  unit?: string | undefined
  better?: EKpiBetter | undefined
  target?: number | null | undefined
}

export type PodRoutineKpiRecordInput = PodRoutineKpiTarget & { key: string; value: number }

export type PodRoutineKpiRemoveInput = PodRoutineKpiTarget & { key: string }

export type PodRoutineKpiRemoval = { removed: boolean; kpis: readonly RoutineKpi[] }

export type PodRoutineKpis = {
  list(input: PodRoutineKpiTarget): Promise<readonly RoutineKpi[]>
  define(input: PodRoutineKpiDefineInput): Promise<RoutineKpi>
  change(input: PodRoutineKpiChangeInput): Promise<RoutineKpi>
  record(input: PodRoutineKpiRecordInput): Promise<RoutineKpi>
  remove(input: PodRoutineKpiRemoveInput): Promise<PodRoutineKpiRemoval>
}

const noRoutineKpis = (): never => {
  throw new Error('this session cannot reach the KPIs of a routine')
}

export const EMPTY_ROUTINE_KPIS: PodRoutineKpis = Object.freeze({
  list: async () => noRoutineKpis(),
  define: async () => noRoutineKpis(),
  change: async () => noRoutineKpis(),
  record: async () => noRoutineKpis(),
  remove: async () => noRoutineKpis(),
})
