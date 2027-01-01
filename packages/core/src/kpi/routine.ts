import { z } from 'zod'

import type { EKpiBetter } from './change'
import { kpiInstantOf, kpiPointSchema, MAX_KPIS, type KpiPoint } from './schema'
import { type IKpiView, kpiViewOf } from './view'

export const ROUTINE_KPI_POINTS = 24
export const MAX_IMPORTED_KPI_POINTS = 200
export const MAX_KPI_KEY = 40
export const MAX_KPI_LABEL = 80
export const MAX_KPI_UNIT = 16

const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/
const FUTURE_SLACK_MS = 24 * 60 * 60 * 1000

export const routineKpiKeySchema = z
  .string()
  .trim()
  .max(MAX_KPI_KEY)
  .regex(SLUG, 'key must be a slug, for example ci-minutes')

export const routineKpiLabelSchema = z.string().trim().min(1).max(MAX_KPI_LABEL)

export const routineKpiUnitSchema = z.string().trim().max(MAX_KPI_UNIT)

export interface IRoutineKpiReading {
  label: string
  unit: string
  better: EKpiBetter
  target: number | null
  points: readonly KpiPoint[]
}

export const routineKpiViewOf = ({
  label,
  unit,
  better,
  target,
  points,
}: IRoutineKpiReading): IKpiView =>
  kpiViewOf({
    label,
    unit,
    better,
    points: [...points],
    ...(target === null ? {} : { target }),
  })

export interface IKpiName {
  key: string
  label: string
}

const namesOf = (kpis: readonly IKpiName[]): string =>
  kpis.map(({ key, label }) => `${key} (${label})`).join(', ')

export const kpiLimitRefusal = (kpis: readonly IKpiName[]): string =>
  `A routine has at most ${MAX_KPIS} KPIs. This one already has: ${namesOf(kpis)}. Remove one, then define the new one.`

export const unknownKpiRefusal = ({
  key,
  kpis,
}: {
  key: string
  kpis: readonly IKpiName[]
}): string => {
  const existing =
    kpis.length === 0 ? 'It has no KPIs yet: define one first.' : `Its KPIs: ${namesOf(kpis)}.`
  return `This routine has no KPI "${key}". ${existing}`
}

export const existingKpiRefusal = (key: string): string =>
  `This routine already has a KPI "${key}": use change to edit it, or record to add a value.`

const importedSchema = z.object({
  points: z
    .array(kpiPointSchema)
    .max(MAX_IMPORTED_KPI_POINTS, `at most ${MAX_IMPORTED_KPI_POINTS} points`),
})

export type ImportedKpiPoints =
  | { ok: true; points: { at: Date; value: number }[] }
  | { ok: false; reason: string }

export const instantAfter = ({ at, previous }: { at: Date; previous: Date | undefined }): Date =>
  previous === undefined || at > previous ? at : new Date(previous.getTime() + 1)

const inDistinctOrder = (
  points: readonly { at: Date; value: number }[],
): { at: Date; value: number }[] => {
  let previous: Date | undefined
  return points
    .toSorted((left, right) => left.at.getTime() - right.at.getTime())
    .map(({ at, value }) => {
      previous = instantAfter({ at, previous })
      return { at: previous, value }
    })
}

export const importedKpiPointsOf = ({
  points,
  now,
}: {
  points: readonly KpiPoint[]
  now: Date
}): ImportedKpiPoints => {
  const parsed = importedSchema.safeParse({ points })
  if (!parsed.success) {
    const issue = parsed.error.issues[0]
    return { ok: false, reason: `${issue?.path.join('.')}: ${issue?.message}` }
  }

  const imported = parsed.data.points.map(({ at, value }) => ({
    at: new Date(kpiInstantOf(at)),
    value,
  }))
  const latest = now.getTime() + FUTURE_SLACK_MS
  const future = points.find((_, index) => (imported[index]?.at.getTime() ?? 0) > latest)
  if (future !== undefined) return { ok: false, reason: `points: ${future.at} is in the future` }

  return { ok: true, points: inDistinctOrder(imported) }
}
