import { EJobKind, EPublisher, ESessionStatus, parseRef } from '@dltech/atlas-core'
import { z } from 'zod'

import { routineKpiSchema } from './routine-kpis'

export const routineRunOutcomeSchema = z.enum(['started', 'skipped-busy', 'skipped', 'failed'])

export const routineSchema = z.strictObject({
  routineId: z.string().min(1),
  projectId: z.string().min(1),
  name: z.string().min(1),
  prompt: z.string().min(1),
  cron: z.string().min(1),
  timezone: z.string().min(1),
  once: z.boolean(),
  publisher: z.enum(EPublisher),
  enabled: z.boolean(),
  model: z.string().nullable(),
  effort: z.string().nullable(),
  fast: z.boolean().nullable(),
  nextRunAt: z.string().min(1),
  lastRunAt: z.string().nullable(),
  lastSessionId: z.string().nullable(),
  createdAt: z.string().min(1),
  updatedAt: z.string().min(1),
  kpis: z.array(routineKpiSchema).optional(),
  jobKind: z.enum(EJobKind).nullable().optional(),
})

export const routineListInputSchema = z.strictObject({
  projectId: z.string().min(1).optional(),
})

export const routineListOutputSchema = z.strictObject({
  routines: z.array(routineSchema),
})

const routineModelRefSchema = z
  .string()
  .min(1)
  .refine(
    (reference) => parseRef(reference) !== undefined,
    'model must be a provider/model ref such as anthropic/claude-opus-5-5',
  )

export const routineCreateInputSchema = z.strictObject({
  projectId: z.string().min(1),
  name: z.string().min(1).max(120),
  prompt: z.string().min(1).max(20_000),
  cron: z.string().min(1).max(120),
  timezone: z.string().min(1).max(80),
  once: z.boolean().optional(),
  publisher: z.enum(EPublisher).optional(),
  enabled: z.boolean().optional(),
  model: routineModelRefSchema.nullable().optional(),
  effort: z.string().min(1).nullable().optional(),
  fast: z.boolean().nullable().optional(),
})

export const routineUpdateInputSchema = z.strictObject({
  routineId: z.string().min(1),
  name: z.string().min(1).max(120).optional(),
  prompt: z.string().max(20_000).optional(),
  cron: z.string().min(1).max(120).optional(),
  timezone: z.string().min(1).max(80).optional(),
  once: z.boolean().optional(),
  publisher: z.enum(EPublisher).optional(),
  enabled: z.boolean().optional(),
  model: routineModelRefSchema.nullable().optional(),
  effort: z.string().min(1).nullable().optional(),
  fast: z.boolean().nullable().optional(),
})

export const routineIdInputSchema = z.strictObject({ routineId: z.string().min(1) })

export const routineGetInputSchema = z.strictObject({
  routineId: z.string().min(1),
  projectId: z.string().min(1).optional(),
})

export const routineRemoveOutputSchema = z.strictObject({ removed: z.boolean() })

export const routineRunOutputSchema = z.strictObject({ sessionId: z.string().min(1) })

export const routineRunRowSchema = z.strictObject({
  runId: z.string().min(1),
  scheduledFor: z.string().min(1),
  outcome: routineRunOutcomeSchema,
  reason: z.string().nullable(),
  sessionId: z.string().nullable(),
  at: z.string().min(1),
  state: z.enum(ESessionStatus).nullable().optional(),
})

export const routineRunsInputSchema = z.strictObject({
  routineId: z.string().min(1),
  limit: z.number().int().min(1).max(100).optional(),
})

export const routineRunsOutputSchema = z.strictObject({ runs: z.array(routineRunRowSchema) })

export type Routine = z.infer<typeof routineSchema>

export const isRoutineFinished = (
  routine: Pick<Routine, 'once' | 'enabled' | 'lastRunAt' | 'nextRunAt'>,
): boolean =>
  routine.once &&
  !routine.enabled &&
  routine.lastRunAt !== null &&
  Date.parse(routine.lastRunAt) >= Date.parse(routine.nextRunAt)

export type RoutineListInput = z.infer<typeof routineListInputSchema>
export type RoutineListOutput = z.infer<typeof routineListOutputSchema>
export type RoutineCreateInput = z.infer<typeof routineCreateInputSchema>
export type RoutineUpdateInput = z.infer<typeof routineUpdateInputSchema>
export type RoutineIdInput = z.infer<typeof routineIdInputSchema>
export type RoutineGetInput = z.infer<typeof routineGetInputSchema>
export type RoutineRemoveOutput = z.infer<typeof routineRemoveOutputSchema>
export type RoutineRunOutput = z.infer<typeof routineRunOutputSchema>
export type RoutineRunRow = z.infer<typeof routineRunRowSchema>
export type RoutineRunsInput = z.infer<typeof routineRunsInputSchema>
export type RoutineRunsOutput = z.infer<typeof routineRunsOutputSchema>
