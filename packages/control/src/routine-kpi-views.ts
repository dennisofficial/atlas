import { ROUTINE_KPI_POINTS } from '@dltech/atlas-core'
import type { RoutineKpi } from '@dltech/atlas-protocol'

import type { ControlTx } from './port'

export const routineKpisIn = async ({
  tx,
  routineIds,
}: {
  tx: ControlTx
  routineIds: readonly string[]
}): Promise<Map<string, RoutineKpi[]>> => {
  const rows = await tx.listRoutineKpis(routineIds)
  const points = await tx.newestRoutineKpiPoints({
    kpiIds: rows.map((row) => row.id),
    limit: ROUTINE_KPI_POINTS,
  })
  const byRoutine = new Map<string, RoutineKpi[]>()
  for (const row of rows) {
    const kpi: RoutineKpi = {
      key: row.key,
      label: row.label,
      unit: row.unit,
      better: row.better,
      target: row.target,
      points: points
        .filter((point) => point.kpiId === row.id)
        .map(({ at, value }) => ({ at, value })),
    }
    byRoutine.set(row.routineId, [...(byRoutine.get(row.routineId) ?? []), kpi])
  }
  return byRoutine
}
