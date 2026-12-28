import { z } from 'zod'

const tagged = (tag: string) => z.object({ [tag]: z.array(z.unknown()) })

const mapOf = tagged('$map')

const setOf = tagged('$set')

const seqSchema = z.number().int().min(0)

const promptSchema = z.union([
  z.object({ ref: seqSchema }),
  z.object({ type: z.literal('user-said'), seq: seqSchema, text: z.string() }),
])

const carriedSchema = z.union([
  promptSchema,
  z.object({
    type: z.literal('assistant-said'),
    seq: seqSchema,
    parts: z.array(z.unknown()),
  }),
])

const waitsSchema = z.object({ unresolved: mapOf, latest: mapOf })

export const hostStateSchema = z.object({
  threadId: z.string().optional(),
  atSeq: seqSchema,
  eventsFolded: seqSchema,
  visibility: z.object({
    spans: z.array(
      z.object({
        createdAt: seqSchema,
        fromSeq: seqSchema,
        throughSeq: seqSchema,
        keepSurvivors: z.boolean(),
        keepTurns: z.boolean(),
        keepSummaries: z.boolean().optional(),
      }),
    ),
  }),
  loop: z.object({
    state: z.object({
      empty: z.boolean(),
      lastSeq: seqSchema.optional(),
      pending: z.array(
        z.object({ type: z.literal('tool-called'), callId: z.string(), seq: seqSchema }),
      ),
      dispatched: setOf,
      approvals: mapOf,
      parked: mapOf,
      cutShortSincePrompt: z.boolean(),
      stoppedSincePrompt: z.boolean(),
    }),
    contextFromSeq: seqSchema.optional(),
    lastVisibleSeq: seqSchema,
    assistantRef: seqSchema.optional(),
  }),
  book: z.object({
    dispatched: mapOf,
    firstFacts: mapOf,
    facts: z.array(z.object({ key: z.string(), kind: z.string(), seq: seqSchema })),
    firstRetries: mapOf,
    retries: z.array(z.object({ key: z.string() })),
    observations: mapOf,
    workspaceRecord: z.object({ prepared: z.boolean() }),
    userSaidSeq: seqSchema,
  }),
  pending: z.object({
    pending: z.array(
      z.object({ inboxId: seqSchema, seq: seqSchema, at: z.string(), kind: z.string() }),
    ),
  }),
  turn: z.object({
    prompts: z.array(promptSchema),
    rotationPrompts: z.array(carriedSchema),
    lastOperatorPrompt: promptSchema.optional(),
    lastReply: carriedSchema.optional(),
    lastReplyBeforePrompt: carriedSchema.optional(),
    open: z.array(
      z.object({
        turnId: z.string(),
        startedAt: z.string(),
        seq: seqSchema,
        prevEndSeq: seqSchema,
      }),
    ),
    lastPromptSeq: z.number().int(),
    lastStopSeq: z.number().int(),
    lastAt: z.string().optional(),
    lastEndSeq: seqSchema,
    operatorBeforeLastEnd: z.boolean(),
    operatorSinceLastEnd: z.boolean(),
    work: z.object({
      shells: z.array(z.unknown()),
      agents: z.array(z.unknown()),
      subscriptions: z.array(z.unknown()),
    }),
  }),
  workspace: z.object({
    retained: z.array(z.object({ event: z.object({ type: z.string() }), effective: seqSchema })),
    latest: seqSchema,
    position: seqSchema,
    prepared: z.boolean(),
    countsPrepared: z.boolean(),
    setupReportPhases: z.array(z.string()),
    preparedInstance: z.object({ instanceId: z.string().optional() }).optional(),
    hasRecordedInstance: z.boolean(),
    wakeFailures: z.object({
      count: z.number().int(),
      maxInboxHead: z.number().int().optional(),
      last: z.object({ reason: z.string(), at: z.string() }).optional(),
    }),
  }),
  resize: z.object({ open: z.unknown().optional(), maxSettled: seqSchema.optional() }),
  repair: z.object({
    openMain: z.array(z.unknown()),
    openChild: mapOf,
    spawned: mapOf,
    waits: waitsSchema,
    failedMain: z.boolean(),
  }),
  meter: z.object({ summaryAfterReading: z.boolean() }).loose(),
  crew: z.object({ children: mapOf, openCalls: mapOf }),
  commands: z.object({
    names: mapOf,
    consumed: z.array(z.unknown()),
    unnamedOutcomeSeqs: mapOf,
  }),
  intake: z.object({ appliedRewindTargets: z.array(seqSchema) }),
  marks: z.object({
    firstPostedInboxId: seqSchema.optional(),
    holdsWorktree: z.boolean(),
    oomIncidentIds: z.array(z.string()),
    fellBackAgents: z.array(z.string()),
    owedStopScopes: mapOf,
    owedTeammateRelays: mapOf,
  }),
  waits: waitsSchema,
  postedAt: z.object({ recent: z.array(z.tuple([seqSchema, z.string()])) }),
  facts: z.object({}).loose(),
  tools: z.object({ names: z.array(z.string()) }),
  pluginViews: z.record(z.string(), z.unknown()),
})
