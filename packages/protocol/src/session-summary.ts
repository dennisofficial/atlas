import {
  EPodPowerPhase,
  ESessionStatus,
  ETurnEndedBy,
  ETurnOutcome,
  turnNotifySchema,
} from '@dltech/atlas-core'
import { z } from 'zod'

export enum ESandboxStatus {
  Provisioning = 'provisioning',
  Running = 'running',
  Stopping = 'stopping',
  Stopped = 'stopped',
  Starting = 'starting',
  Restarting = 'restarting',
  Updating = 'updating',
  Sleeping = 'sleeping',
  Waking = 'waking',
  Failed = 'failed',
  Deleting = 'deleting',
  Deleted = 'deleted',
}

export const sessionCreateOutputSchema = z.strictObject({
  sessionId: z.string().min(1),
  mainThreadId: z.string().min(1),
})

export const sessionRowStatusSchema = z.strictObject({
  state: z.enum(ESessionStatus),
  reason: z.string().optional(),
  since: z.string().optional(),
})

export const prChecksSchema = z.strictObject({
  running: z.number().int().min(0),
  passed: z.number().int().min(0),
  failed: z.number().int().min(0),
  expected: z.number().int().min(0).optional(),
})

export const sessionRowPullRequestSchema = z.strictObject({
  repo: z.string().min(1),
  number: z.number().int().min(1),
  url: z.string().min(1),
  state: z.string().nullable(),
  checks: prChecksSchema.nullable(),
  mergeable: z.boolean().nullable(),
  mergeQueued: z.boolean().optional(),
  autoMerge: z.boolean().optional(),
})

export const sessionModelChoiceSchema = z.strictObject({
  ref: z.string().min(1),
  effort: z.string().min(1),
  fast: z.boolean(),
})

export type SessionModelChoice = z.infer<typeof sessionModelChoiceSchema>

export const sessionModelChoiceOf = (row: {
  modelRef: string
  modelEffort: string
  modelFast: boolean
}): SessionModelChoice => ({
  ref: row.modelRef,
  effort: row.modelEffort,
  fast: row.modelFast,
})

export const sessionSandboxStatusSchema = z.strictObject({
  status: z.nativeEnum(ESandboxStatus),
  at: z.string().min(1),
  reason: z.string().optional(),
})

export type SessionSandboxStatus = z.infer<typeof sessionSandboxStatusSchema>

export const podPowerSchema = z.strictObject({
  phase: z.enum(EPodPowerPhase),
  since: z.string().optional(),
  error: z.string().optional(),
})

export type PodPowerOutput = z.infer<typeof podPowerSchema>

export const sessionTurnEndingSchema = z.strictObject({
  seq: z.number().int().min(0),
  outcome: z.enum(ETurnOutcome),
  by: z.enum(ETurnEndedBy),
  at: z.string().min(1).optional(),
  notify: turnNotifySchema.optional(),
})

export const sessionSummarySchema = z.strictObject({
  sessionId: z.string().min(1),
  projectId: z.string().min(1).nullable(),
  title: z.string().nullable(),
  naming: z.boolean(),
  mainThreadId: z.string().min(1),
  createdAt: z.string().min(1),
  updatedAt: z.string().min(1),
  archivedAt: z.string().nullable(),
  sandboxRemoved: z.boolean().optional(),
  excerpt: z.string().optional(),
  lastAssistantSeq: z.number().int().min(0).optional(),
  lastTurn: sessionTurnEndingSchema.nullable().optional(),
  headSeq: z.number().int().min(0).optional(),
  readSeq: z.number().int().min(0).nullable().optional(),
  spawnedBy: z.string().min(1).nullable().optional(),
  nested: z.boolean().optional(),
  routineId: z.string().min(1).nullable().optional(),
  model: sessionModelChoiceSchema,
  status: sessionRowStatusSchema.optional(),
  primaryBranch: z.string().nullable().optional(),
  pullRequest: sessionRowPullRequestSchema.nullable().optional(),
  sandbox: sessionSandboxStatusSchema.nullable().optional(),
  power: podPowerSchema.optional(),
})

export const sessionListOutputSchema = z.strictObject({
  sessions: z.array(sessionSummarySchema),
})

export type SessionCreateOutput = z.infer<typeof sessionCreateOutputSchema>
export type SessionSummary = z.infer<typeof sessionSummarySchema>
export type SessionListOutput = z.infer<typeof sessionListOutputSchema>
