import { EKpiBetter } from '@dltech/atlas-core'
import { type Tx } from '@dltech/atlas-db'
import { PG_ROUTINES_CHANGED_CHANNEL } from '@dltech/atlas-protocol'
import { z } from 'zod'

import type {
  RoutineKpiPointRow,
  RoutineKpiRecordedRow,
  RoutineKpiRow,
  RoutineKpiTx,
} from '../routine-kpi-port'

const betterSchema = z.enum(EKpiBetter)

const listKpisIn = async (params: {
  tx: Tx
  routineIds: readonly string[]
}): Promise<RoutineKpiRow[]> => {
  if (params.routineIds.length === 0) return []
  const rows = await params.tx.orm.public.RoutineKpi.where((kpi) =>
    kpi.routineId.in([...params.routineIds]),
  )
    .orderBy([(kpi) => kpi.createdAt.asc(), (kpi) => kpi.key.asc()])
    .all()
  return rows.map((row) => ({
    id: row.id,
    routineId: row.routineId,
    key: row.key,
    label: row.label,
    unit: row.unit,
    better: betterSchema.parse(row.better),
    target: row.target,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  }))
}

const newestPointsIn = async (params: {
  tx: Tx
  kpiIds: readonly string[]
  limit: number
}): Promise<RoutineKpiPointRow[]> => {
  if (params.kpiIds.length === 0) return []
  const kpis = await params.tx.orm.public.RoutineKpi.where((kpi) => kpi.id.in([...params.kpiIds]))
    .select('id')
    .include('points', (points) =>
      points.orderBy([(point) => point.at.desc(), (point) => point.id.desc()]).limit(params.limit),
    )
    .all()
  return kpis.flatMap((kpi) =>
    kpi.points.toReversed().map((row) => ({ ...row, at: row.at.toISOString() })),
  )
}

const upsertPointIn = async (params: { tx: Tx; point: RoutineKpiRecordedRow }): Promise<void> => {
  const { id, kpiId, sessionId, value } = params.point
  const at = new Date(params.point.at)
  await params.tx.orm.public.RoutineKpiPoint.upsert({
    create: { id, kpiId, sessionId, value, at },
    update: { value, at },
    conflictOn: { kpiId, sessionId },
  })
}

const announceRoutinesIn = async (params: {
  tx: Tx
  userId: string
  projectId: string
}): Promise<void> => {
  const { tx, userId, projectId } = params
  const payload = JSON.stringify({ userId, projectId })
  await tx.query(
    tx.raw
      .sql`SELECT (pg_notify(${PG_ROUTINES_CHANGED_CHANNEL}, ${payload}) IS NULL)::text AS "sent"`
      .returnsRow({ sent: 'pg/text@1' })
      .build(),
  )
}

export const routineKpiTxOf = (tx: Tx): RoutineKpiTx => ({
  async listRoutineKpis(routineIds) {
    return listKpisIn({ tx, routineIds })
  },
  async insertRoutineKpi(row) {
    await tx.orm.public.RoutineKpi.create({
      ...row,
      createdAt: new Date(row.createdAt),
      updatedAt: new Date(row.updatedAt),
    })
  },
  async updateRoutineKpi({ id, label, unit, better, target, updatedAt }) {
    await tx.orm.public.RoutineKpi.where({ id }).update({
      label,
      unit,
      better,
      target,
      updatedAt: new Date(updatedAt),
    })
  },
  async deleteRoutineKpi(kpiId) {
    await tx.orm.public.RoutineKpi.where({ id: kpiId }).delete()
  },
  async upsertRoutineKpiPoint(point) {
    await upsertPointIn({ tx, point })
  },
  async insertRoutineKpiPoints(points) {
    if (points.length === 0) return
    await tx.orm.public.RoutineKpiPoint.createAndCount(
      points.map((point) => ({ ...point, at: new Date(point.at) })),
    )
  },
  async newestRoutineKpiPoints(params) {
    return newestPointsIn({ tx, ...params })
  },
  async announceRoutines(change) {
    await announceRoutinesIn({ tx, ...change })
  },
})
