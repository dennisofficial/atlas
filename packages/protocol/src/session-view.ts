import { commandEntrySchema } from '@dltech/atlas-commands'
import { z } from 'zod'

import { sessionMcpTaskSchema } from './session-mcp-tasks'
import { sessionSubscriptionSchema } from './session-subscriptions'
import { sessionStatusOutputSchema } from './session-status'
import { prChecksSchema } from './session-summary'

export const sessionRetryInputSchema = z.strictObject({
  sessionId: z.string().min(1),
  agentId: z.string().min(1).optional(),
})

export const sessionStopInputSchema = z.strictObject({
  sessionId: z.string().min(1),
})

export const sessionCommandInputSchema = z.strictObject({
  sessionId: z.string().min(1),
  name: z.string().min(1),
  args: z.unknown(),
})

export const sessionViewInputSchema = z.strictObject({
  sessionId: z.string().min(1),
})

export const sessionRetryOutputSchema = z.strictObject({ inboxId: z.number().int().min(1) })

export const sessionStopOutputSchema = z.strictObject({ inboxId: z.number().int().min(1) })

export const sessionCommandOutputSchema = z.strictObject({
  inboxId: z.number().int().min(1).optional(),
})

export const sessionCommandsOutputSchema = z.strictObject({
  commands: z.array(commandEntrySchema),
})

export type SessionCommandsOutput = z.infer<typeof sessionCommandsOutputSchema>

const tokenSpendShape = {
  inputTokens: z.number().int().min(0),
  outputTokens: z.number().int().min(0),
  cacheReadTokens: z.number().int().min(0),
  cacheWriteTokens: z.number().int().min(0),
}

export const sessionSpendRowSchema = z.strictObject({
  providerId: z.string(),
  modelId: z.string(),
  ...tokenSpendShape,
  costUsd: z.number().min(0).optional(),
  unpricedTokens: z.strictObject(tokenSpendShape).optional(),
})

export const sessionSpendTallySchema = z.strictObject({
  ...tokenSpendShape,
  uncachedInputTokens: z.number().int(),
  costUsd: z.number().nullable(),
})

export const sessionContextMeterSchema = z.strictObject({
  used: z.number().min(0).nullable(),
  window: z.number().nullable(),
  measuredThroughSeq: z.number().int().nullable(),
  breakdown: z
    .array(z.strictObject({ label: z.string(), tokens: z.number().int().min(0) }))
    .readonly()
    .nullable()
    .optional(),
})

export const sessionCheckoutsSchema = z.strictObject({
  repos: z.array(
    z.strictObject({
      repo: z.string(),
      base: z.string().nullable(),
      head: z.string().nullable(),
      branches: z.array(
        z.strictObject({
          name: z.string(),
          sha: z.string(),
          worktreePath: z.string().nullable(),
        }),
      ),
    }),
  ),
  primary: z.strictObject({ repo: z.string(), branch: z.string() }).nullable(),
})

export const sessionPullRequestStateSchema = z.strictObject({
  title: z.string(),
  state: z.string(),
  headSha: z.string(),
  checks: prChecksSchema,
  mergeable: z.boolean().nullable(),
  mergeQueued: z.boolean().optional(),
  autoMerge: z.boolean().optional(),
  updatedAt: z.string(),
})

export const sessionLinkedPullRequestSchema = z.strictObject({
  repo: z.string().min(1),
  number: z.number().int().min(1),
  url: z.string().min(1),
  branch: z.string(),
  state: sessionPullRequestStateSchema.nullable(),
})

export const sessionViewOutputSchema = z.strictObject({
  at: z.number().int().min(0),
  status: sessionStatusOutputSchema,
  context: sessionContextMeterSchema.nullable(),
  spend: z.strictObject({
    rows: z.array(sessionSpendRowSchema),
    tally: sessionSpendTallySchema,
  }),
  compute: z.strictObject({
    costUsd: z.number().nullable(),
    running: z.boolean(),
    tick: z
      .strictObject({ at: z.number().int().min(0), rateUsdPerHour: z.number().min(0) })
      .nullable(),
  }),
  checkouts: sessionCheckoutsSchema,
  pullRequests: z.array(sessionLinkedPullRequestSchema),
  subscriptions: z.array(sessionSubscriptionSchema),
  mcpTasks: z.array(sessionMcpTaskSchema).optional(),
  pluginViews: z.record(z.string(), z.unknown()),
})

export const promptMarkSchema = z.strictObject({
  key: z.string().min(1),
  seq: z.number().int().min(1),
  preview: z.string(),
  text: z.string(),
})

export const sessionPromptsOutputSchema = z.strictObject({
  prompts: z.array(promptMarkSchema).readonly(),
})

export type PromptMarkOutput = z.infer<typeof promptMarkSchema>
export type SessionPromptsOutput = z.infer<typeof sessionPromptsOutputSchema>

export type SessionRetryInput = z.infer<typeof sessionRetryInputSchema>
export type SessionRetryOutput = z.infer<typeof sessionRetryOutputSchema>
export type SessionStopInput = z.infer<typeof sessionStopInputSchema>
export type SessionStopOutput = z.infer<typeof sessionStopOutputSchema>
export type SessionCommandInput = z.infer<typeof sessionCommandInputSchema>
export type SessionCommandOutput = z.infer<typeof sessionCommandOutputSchema>
export type SessionViewInput = z.infer<typeof sessionViewInputSchema>
export type SessionViewOutput = z.infer<typeof sessionViewOutputSchema>
