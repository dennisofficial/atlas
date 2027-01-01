import type { RoutineKpiPointRow, RoutineKpiRow, RoutineKpiTx } from '../../routine-kpi-port'
import type { State } from './memory-state'

const byCreation = (left: RoutineKpiRow, right: RoutineKpiRow): number =>
  left.createdAt.localeCompare(right.createdAt) || left.key.localeCompare(right.key)

const byTime = (left: RoutineKpiPointRow, right: RoutineKpiPointRow): number =>
  left.at.localeCompare(right.at) || left.id.localeCompare(right.id)

export const dropRoutineKpisIn = ({
  state,
  keep,
}: {
  state: State
  keep: (kpi: RoutineKpiRow) => boolean
}): void => {
  state.routineKpis = state.routineKpis.filter(keep)
  const left = new Set(state.routineKpis.map((kpi) => kpi.id))
  state.routineKpiPoints = state.routineKpiPoints.filter((point) => left.has(point.kpiId))
}

export const routineKpiTxOf = ({ state }: { state: State }): RoutineKpiTx => ({
  async listRoutineKpis(routineIds) {
    return state.routineKpis
      .filter((kpi) => routineIds.includes(kpi.routineId))
      .toSorted(byCreation)
      .map((kpi) => ({ ...kpi }))
  },
  async insertRoutineKpi(row) {
    state.routineKpis.push({ ...row })
  },
  async updateRoutineKpi(row) {
    state.routineKpis = state.routineKpis.map((kpi) => (kpi.id === row.id ? { ...row } : kpi))
  },
  async deleteRoutineKpi(kpiId) {
    dropRoutineKpisIn({ state, keep: (kpi) => kpi.id !== kpiId })
  },
  async upsertRoutineKpiPoint(point) {
    const held = state.routineKpiPoints.find(
      (other) => other.kpiId === point.kpiId && other.sessionId === point.sessionId,
    )
    const next = held === undefined ? point : { ...held, value: point.value, at: point.at }
    state.routineKpiPoints = [...state.routineKpiPoints.filter((other) => other !== held), next]
  },
  async insertRoutineKpiPoints(points) {
    state.routineKpiPoints.push(...points.map((point) => ({ ...point })))
  },
  async newestRoutineKpiPoints({ kpiIds, limit }) {
    return kpiIds.flatMap((kpiId) =>
      state.routineKpiPoints
        .filter((point) => point.kpiId === kpiId)
        .toSorted(byTime)
        .slice(-limit)
        .map((point) => ({ ...point })),
    )
  },
  async announceRoutines({ projectId }) {
    state.routineChanges.push(projectId)
  },
})
