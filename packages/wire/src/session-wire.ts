import { z } from 'zod'

export const wireThreadSchema = z.object({
  id: z.string(),
  sessionId: z.string().optional(),
  title: z.string().optional(),
  head: z.number().int(),
  createdAt: z.string(),
  updatedAt: z.string(),
  parent: z.object({ threadId: z.string(), forkSeq: z.number().int() }).optional(),
  forkMode: z.enum(['reference', 'copy']).optional(),
  agent: z.object({ spawnedBy: z.string(), type: z.string() }).optional(),
  workspace: z.string().nullable(),
  repo: z.string().nullable(),
  model: z.object({ ref: z.string(), effort: z.string(), fast: z.boolean().optional() }).optional(),
  worktree: z.object({ path: z.string(), branch: z.string() }).optional(),
  checkout: z
    .object({ path: z.string().nullable(), branch: z.string().nullable(), detached: z.boolean() })
    .optional(),
  pullRequests: z
    .array(
      z.object({
        number: z.number(),
        url: z.string(),
        repo: z.string(),
        branch: z.string(),
        state: z.string().optional(),
        title: z.string().optional(),
        checksRunning: z.number().int().nonnegative().optional(),
        checksPassed: z.number().int().nonnegative().optional(),
        checksFailed: z.number().int().nonnegative().optional(),
        mergeable: z.boolean().nullable().optional(),
        via: z.object({ threadId: z.string(), title: z.string().nullable() }).optional(),
      }),
    )
    .optional(),
  subscriptions: z
    .array(z.object({ provider: z.string(), target: z.json(), status: z.string() }))
    .optional(),
  executionLocation: z.string().optional(),
  runner: z.string().optional(),
  projectId: z.string().nullable().optional(),
  pinnedAt: z.string().nullable().optional(),
  archivedAt: z.string().nullable().optional(),
  status: z
    .object({
      working: z.boolean(),
      awaiting: z.enum(['approval', 'input']).nullable(),
      lastOutcome: z.enum(['completed', 'failed', 'stopped']).nullable(),
      podState: z.enum(['none', 'booting', 'running', 'parked', 'failed', 'retired']),
      lastAssistantSeq: z.number().int(),
      readSeq: z.number().int().nullable(),
    })
    .optional(),
})

export type WireThread = z.infer<typeof wireThreadSchema>

export const wireEventSchema = z.object({
  id: z.string(),
  threadId: z.string(),
  seq: z.number().int(),
  runId: z.string(),
  parentRunId: z.string().optional(),
  depth: z.number().int(),
  at: z.string(),
  type: z.string(),
  body: z.string(),
  contextSlot: z.string().optional(),
  contextKey: z.string().optional(),
  contextDigest: z.string().optional(),
})

export type WireEvent = z.infer<typeof wireEventSchema>
