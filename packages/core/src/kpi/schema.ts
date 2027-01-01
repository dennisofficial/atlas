import { z } from 'zod'

import { EKpiBetter } from './change'

export const MAX_KPIS = 3

const atSchema = z.union([z.iso.date(), z.iso.datetime({ offset: true, local: true })])

export const kpiPointSchema = z.object({ at: atSchema, value: z.number() })

const HAS_OFFSET = /(?:Z|[+-]\d{2}:?\d{2})$/

export const kpiInstantOf = (at: string): number =>
  Date.parse(at.includes('T') && !HAS_OFFSET.test(at) ? `${at}Z` : at)

const inOrder = (points: readonly { at: string }[]): boolean =>
  points.every(
    (point, index) =>
      index === 0 || kpiInstantOf(points[index - 1]?.at ?? '') <= kpiInstantOf(point.at),
  )

export const kpiSchema = z.object({
  label: z.string().trim().min(1),
  unit: z.string().trim().default(''),
  better: z.enum(EKpiBetter),
  target: z.number().optional(),
  points: z.array(kpiPointSchema).min(1).refine(inOrder, 'points must be ordered by at'),
})

export type Kpi = z.infer<typeof kpiSchema>

export type KpiPoint = z.infer<typeof kpiPointSchema>

const kpiBlockSchema = z.union([
  kpiSchema.transform((kpi) => [kpi]),
  z.array(kpiSchema).min(1).max(MAX_KPIS),
])

export const parseKpiBlock = (source: string): Kpi[] | null => {
  try {
    const parsed = kpiBlockSchema.safeParse(JSON.parse(source))
    return parsed.success ? parsed.data : null
  } catch {
    return null
  }
}
