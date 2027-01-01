import { randomUUID } from 'node:crypto'

import {
  type EKpiBetter,
  existingKpiRefusal,
  importedKpiPointsOf,
  instantAfter,
  kpiLimitRefusal,
  MAX_KPIS,
  routineKpiKeySchema,
  routineKpiLabelSchema,
  routineKpiUnitSchema,
  unknownKpiRefusal,
  type KpiPoint,
} from '@dltech/atlas-core'
import type { RoutineKpi } from '@dltech/atlas-protocol'
import { z } from 'zod'

import { RoutineKpiRefusedError } from './errors'
import type { ControlTx, RoutineRow } from './port'
import type { RoutineKpiRow } from './routine-kpi-port'
import { routineKpisIn } from './routine-kpi-views'

export type RoutineKpiDraft = {
  key: string
  label: string
  unit?: string | undefined
  better: EKpiBetter
  target?: number | null | undefined
}

export type RoutineKpiPatch = {
  label?: string | undefined
  unit?: string | undefined
  better?: EKpiBetter | undefined
  target?: number | null | undefined
}

const checked = <T>({ schema, value }: { schema: z.ZodType<T>; value: unknown }): T => {
  const parsed = schema.safeParse(value)
  if (parsed.success) return parsed.data
  throw new RoutineKpiRefusedError(parsed.error.issues[0]?.message ?? 'invalid value')
}

const fieldsOf = (patch: RoutineKpiPatch) => ({
  ...(patch.label === undefined
    ? {}
    : { label: checked({ schema: routineKpiLabelSchema, value: patch.label }) }),
  ...(patch.unit === undefined
    ? {}
    : { unit: checked({ schema: routineKpiUnitSchema, value: patch.unit }) }),
  ...(patch.better === undefined ? {} : { better: patch.better }),
  ...(patch.target === undefined
    ? {}
    : { target: checked({ schema: z.number().nullable(), value: patch.target }) }),
})

export const kpisOfRoutineIn = async ({
  tx,
  routineId,
}: {
  tx: ControlTx
  routineId: string
}): Promise<RoutineKpi[]> =>
  (await routineKpisIn({ tx, routineIds: [routineId] })).get(routineId) ?? []

const kpiIn = async (args: {
  tx: ControlTx
  routineId: string
  key: string
}): Promise<RoutineKpiRow> => {
  const rows = await args.tx.listRoutineKpis([args.routineId])
  const row = rows.find((kpi) => kpi.key === args.key)
  if (row !== undefined) return row
  throw new RoutineKpiRefusedError(unknownKpiRefusal({ key: args.key, kpis: rows }))
}

const viewIn = async (args: {
  tx: ControlTx
  routine: RoutineRow
  key: string
}): Promise<RoutineKpi> => {
  const { tx, routine, key } = args
  const kpis = await kpisOfRoutineIn({ tx, routineId: routine.routineId })
  const kpi = kpis.find((candidate) => candidate.key === key)
  if (kpi === undefined) throw new Error(`routine KPI ${key} vanished mid-write`)
  await tx.announceRoutines({ userId: routine.userId, projectId: routine.projectId })
  return kpi
}

export const defineRoutineKpiIn = async (args: {
  tx: ControlTx
  routine: RoutineRow
  draft: RoutineKpiDraft
  points: readonly KpiPoint[]
  at: string
}): Promise<RoutineKpi> => {
  const { tx, routine, draft, at } = args
  const key = checked({ schema: routineKpiKeySchema, value: draft.key })
  const existing = await tx.listRoutineKpis([routine.routineId])
  if (existing.some((kpi) => kpi.key === key))
    throw new RoutineKpiRefusedError(existingKpiRefusal(key))
  if (existing.length >= MAX_KPIS) throw new RoutineKpiRefusedError(kpiLimitRefusal(existing))

  const imported = importedKpiPointsOf({ points: args.points, now: new Date(at) })
  if (!imported.ok) throw new RoutineKpiRefusedError(imported.reason)

  const id = randomUUID()
  await tx.insertRoutineKpi({
    id,
    routineId: routine.routineId,
    key,
    unit: '',
    target: null,
    label: checked({ schema: routineKpiLabelSchema, value: draft.label }),
    better: draft.better,
    ...fieldsOf({ unit: draft.unit, target: draft.target }),
    createdAt: at,
    updatedAt: at,
  })
  await tx.insertRoutineKpiPoints(
    imported.points.map((point) => ({
      id: randomUUID(),
      kpiId: id,
      sessionId: null,
      value: point.value,
      at: point.at.toISOString(),
    })),
  )
  return viewIn({ tx, routine, key })
}

export const changeRoutineKpiIn = async (args: {
  tx: ControlTx
  routine: RoutineRow
  key: string
  patch: RoutineKpiPatch
  at: string
}): Promise<RoutineKpi> => {
  const { tx, routine, key, patch, at } = args
  const row = await kpiIn({ tx, routineId: routine.routineId, key })
  await tx.updateRoutineKpi({ ...row, ...fieldsOf(patch), updatedAt: at })
  return viewIn({ tx, routine, key })
}

export const recordRoutineKpiIn = async (args: {
  tx: ControlTx
  routine: RoutineRow
  key: string
  value: number
  sessionId: string
  at: string
}): Promise<RoutineKpi> => {
  const { tx, routine, key, sessionId, at } = args
  const value = checked({ schema: z.number(), value: args.value })
  const row = await kpiIn({ tx, routineId: routine.routineId, key })
  const [newest] = await tx.newestRoutineKpiPoints({ kpiIds: [row.id], limit: 1 })
  const instant = instantAfter({
    at: new Date(at),
    previous: newest === undefined ? undefined : new Date(newest.at),
  })
  await tx.upsertRoutineKpiPoint({
    id: randomUUID(),
    kpiId: row.id,
    sessionId,
    value,
    at: instant.toISOString(),
  })
  return viewIn({ tx, routine, key })
}

export const removeRoutineKpiIn = async (args: {
  tx: ControlTx
  routine: RoutineRow
  key: string
}): Promise<{ removed: boolean; kpis: RoutineKpi[] }> => {
  const { tx, routine, key } = args
  const rows = await tx.listRoutineKpis([routine.routineId])
  const row = rows.find((kpi) => kpi.key === key)
  if (row !== undefined) {
    await tx.deleteRoutineKpi(row.id)
    await tx.announceRoutines({ userId: routine.userId, projectId: routine.projectId })
  }
  return {
    removed: row !== undefined,
    kpis: await kpisOfRoutineIn({ tx, routineId: routine.routineId }),
  }
}
