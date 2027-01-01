import { EKpiBetter } from '@dltech/atlas-core'
import { z } from 'zod'

export const routineKpiSchema = z.strictObject({
  key: z.string().min(1),
  label: z.string().min(1),
  unit: z.string(),
  better: z.enum(EKpiBetter),
  target: z.number().nullable(),
  points: z.array(z.strictObject({ at: z.string().min(1), value: z.number() })),
})

export const routineKpiRemoveInputSchema = z.strictObject({
  routineId: z.string().min(1),
  key: z.string().min(1),
})

export const routineKpiRemoveOutputSchema = z.strictObject({ removed: z.boolean() })

export type RoutineKpi = z.infer<typeof routineKpiSchema>
export type RoutineKpiRemoveInput = z.infer<typeof routineKpiRemoveInputSchema>
export type RoutineKpiRemoveOutput = z.infer<typeof routineKpiRemoveOutputSchema>
