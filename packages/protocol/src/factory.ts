import { EDataSource, EJobKind, EMergePolicy, ESessionStatus } from '@dltech/atlas-core'
import { isOneLine, JOB_NAME_BREAK_REFUSAL, MAX_OPEN_WORK_LIMIT } from '@dltech/atlas-core'
import { z } from 'zod'

import { backlogDecisionsOutputSchema, backlogItemSummarySchema } from './backlog'
import { routineRunOutcomeSchema, routineSchema } from './routines'

const factoryStateSchema = z.strictObject({ enabled: z.boolean() })

export const factoryRepositorySchema = z.strictObject({
  repo: z.string().min(1),
  policy: z.enum(EMergePolicy),
})

export const factoryRunSchema = z.strictObject({
  runId: z.string().min(1),
  at: z.string().min(1),
  outcome: routineRunOutcomeSchema,
  reason: z.string().nullable(),
  sessionId: z.string().nullable(),
  state: z.enum(ESessionStatus).nullable(),
})

export const factoryJobSchema = z.strictObject({
  routine: routineSchema,
  instructions: z.string(),
  nextRunAt: z.string().nullable(),
  lastRun: factoryRunSchema.nullable(),
})

export const factoryViewSchema = z.strictObject({
  projectId: z.string().min(1),
  projectName: z.string(),
  factory: factoryStateSchema.nullable(),
  repositories: z.array(factoryRepositorySchema),
  openWorkLimit: z.number().int().nullable(),
  jobs: z.array(factoryJobSchema),
  shipped: z.array(backlogItemSummarySchema),
  shippedTotal: z.number().int().min(0),
  missingSources: z.array(z.enum(EDataSource)),
})

export const factoryFailedJobSchema = z.strictObject({
  routineId: z.string().min(1),
  name: z.string(),
  at: z.string().min(1),
  reason: z.string().nullable(),
  sessionId: z.string().nullable(),
})

export const factoryJobRunSchema = factoryRunSchema.extend({
  routineId: z.string().min(1),
  name: z.string(),
})

export const factoryProjectSummarySchema = z.strictObject({
  projectId: z.string().min(1),
  projectName: z.string(),
  factory: factoryStateSchema.nullable(),
  shipped: z.number().int().min(0),
  inReview: z.number().int().min(0),
  decisions: z.number().int().min(0),
  nextRunAt: z.string().nullable(),
  failedJobs: z.array(factoryFailedJobSchema),
  lastRuns: z.array(factoryJobRunSchema),
})

export const factoryListOutputSchema = z.strictObject({
  projects: z.array(factoryProjectSummarySchema),
  decisions: backlogDecisionsOutputSchema.shape.items,
  decisionsTotal: z.number().int().min(0),
})

const sinceSchema = z.iso.datetime({ offset: true }).optional()

export const factoryListInputSchema = z.strictObject({ since: sinceSchema })

export const factoryReadInputSchema = z.strictObject({
  projectId: z.string().min(1),
  since: sinceSchema,
})

const jobFields = {
  kind: z.enum(EJobKind),
  name: z.string().min(1).max(120).refine(isOneLine, JOB_NAME_BREAK_REFUSAL).optional(),
  instructions: z.string().max(20_000).optional(),
  cron: z.string().min(1).max(120).optional(),
  enabled: z.boolean().optional(),
  model: z.string().min(1).nullable().optional(),
  effort: z.string().min(1).nullable().optional(),
  fast: z.boolean().nullable().optional(),
}

export const factoryJobInputSchema = z.strictObject(jobFields)

const timezoneSchema = z.string().min(1).max(80)

const openWorkLimitSchema = z.number().int().min(1).max(MAX_OPEN_WORK_LIMIT).nullable().optional()

const repositoriesSchema = z.array(factoryRepositorySchema).max(20).optional()

export const factoryTurnOnInputSchema = z.strictObject({
  projectId: z.string().min(1),
  timezone: timezoneSchema,
  jobs: z.array(factoryJobInputSchema).max(30).optional(),
  repositories: repositoriesSchema,
  openWorkLimit: openWorkLimitSchema,
})

export const factoryProjectInputSchema = z.strictObject({ projectId: z.string().min(1) })

export const factoryUpdateInputSchema = z.strictObject({
  projectId: z.string().min(1),
  repositories: repositoriesSchema,
  openWorkLimit: openWorkLimitSchema,
})

export const factoryAddJobInputSchema = z.strictObject({
  projectId: z.string().min(1),
  timezone: timezoneSchema,
  ...jobFields,
})

export const routinePromptOutputSchema = z.strictObject({ prompt: z.string() })

export type FactoryRepository = z.infer<typeof factoryRepositorySchema>
export type FactoryRun = z.infer<typeof factoryRunSchema>
export type FactoryJob = z.infer<typeof factoryJobSchema>
export type FactoryJobRun = z.infer<typeof factoryJobRunSchema>
export type FactoryView = z.infer<typeof factoryViewSchema>
export type FactoryFailedJob = z.infer<typeof factoryFailedJobSchema>
export type FactoryProjectSummary = z.infer<typeof factoryProjectSummarySchema>
export type FactoryListOutput = z.infer<typeof factoryListOutputSchema>
export type FactoryListInput = z.infer<typeof factoryListInputSchema>
export type FactoryReadInput = z.infer<typeof factoryReadInputSchema>
export type FactoryJobInput = z.infer<typeof factoryJobInputSchema>
export type FactoryTurnOnInput = z.infer<typeof factoryTurnOnInputSchema>
export type FactoryProjectInput = z.infer<typeof factoryProjectInputSchema>
export type FactoryUpdateInput = z.infer<typeof factoryUpdateInputSchema>
export type FactoryAddJobInput = z.infer<typeof factoryAddJobInputSchema>
export type RoutinePromptOutput = z.infer<typeof routinePromptOutputSchema>
