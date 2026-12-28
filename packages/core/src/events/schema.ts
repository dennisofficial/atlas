import { z } from 'zod'

import { attachmentSchema } from '../attachments/attachment-schema'
import { diagramRepairedSchema } from '../diagrams/diagram-body'
import { EMcpTaskEndReason, EMcpTaskOutcome } from '../mcp/task'
import { EFinishReason } from '../stream/chunk'
import { ETldrStatus } from '../tldr/status'
import { ELane } from '../context/envelope'
import {
  EAssistantPlaceholder,
  ECompactionAnchor,
  EMessageOrigin,
  EOperatorInputOutcome,
  EResumePoint,
  type EventBody,
  type ResumeDiscard,
} from './body'
import type { EventEnvelope } from './envelope'
import {
  assistantPartSchema,
  saidFileSchema,
  saidImageSchema,
  saidMediaSchema,
  saidUploadSchema,
  stepUsageSchema,
} from './part-schema'
import { agentEventSchemas } from './agent-schema'
import { podEventSchemas } from './pod-schema'
import { policyEventSchemas } from './policy-schema'
import { prEventSchemas } from './pr-schema'
import { runEventSchemas } from './run-schema'
import { shellEventSchemas } from './shell-schema'
import { toolEventSchemas } from './tool-schema'
import { workspaceEventSchemas } from './workspace-schema'
import { runFailureSchema } from './run-failure'
import { threadIdSchema, eventIdSchema, runIdSchema } from './ids'
import {
  modelWaitCauseSchema,
  waitEpisodeRefSchema,
  waitingForModelSchema,
} from '../model-recovery/waiting'
import {
  subscriptionChangedSchema,
  subscriptionCreatedSchema,
  subscriptionEndedSchema,
} from '../subscriptions/schema'

export { saidUploadSchema }

export const eventEnvelopeSchema: z.ZodType<EventEnvelope> = z.object({
  id: eventIdSchema,
  seq: z.number().int().positive(),
  threadId: threadIdSchema,
  runId: runIdSchema,
  parentRunId: runIdSchema.optional(),
  depth: z.number().int().nonnegative(),
  at: z.string().min(1),
})

const resumeDiscardSchema: z.ZodType<ResumeDiscard> = z.object({
  fromSeq: z.number().int().min(1),
  throughSeq: z.number().int().min(1),
})

const coreEventBodySchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('user-said'),
    text: z.string(),
    sender: z.object({ session: z.string() }).optional(),
    via: z.enum(EMessageOrigin).optional(),
    lane: z.enum(ELane).optional(),
    requestId: z.string().min(1).optional(),
    inboxId: z.number().int().min(1).optional(),
    clientId: z.string().min(1).optional(),
    images: z.array(saidImageSchema).optional(),
    files: z.array(saidFileSchema).optional(),
    uploads: z.array(saidUploadSchema).optional(),
    media: z.array(saidMediaSchema).optional(),
    attachments: z.array(attachmentSchema).optional(),
  }),
  z.object({
    type: z.literal('assistant-said'),
    parts: z.array(assistantPartSchema),
    interrupted: z.boolean().optional(),
    placeholder: z.enum(EAssistantPlaceholder).optional(),
    aborted: z.literal('handoff').optional(),
    stopped: z.literal(true).optional(),
    fast: z.literal(true).optional(),
    finish: z.enum(EFinishReason).optional(),
    usage: stepUsageSchema.optional(),
    attachments: z.array(attachmentSchema).optional(),
  }),
  ...toolEventSchemas,
  z.object({
    type: z.literal('context-loaded'),
    slot: z.string(),
    key: z.string(),
    content: z.string(),
    triggeredBy: z.string().optional(),
  }),
  z.object({
    type: z.literal('nudge'),
    text: z.string(),
    lifetimeSteps: z.number().int().nonnegative(),
    contextTokens: z.number().int().nonnegative().optional(),
  }),
  z.object({ type: z.literal('mcp-sign-in-granted'), server: z.string() }),
  z.object({
    type: z.literal('mcp-task-ended'),
    server: z.string(),
    tool: z.string(),
    taskId: z.string(),
    toolCallId: z.string().min(1),
    startedAt: z.string(),
    outcome: z.enum(EMcpTaskOutcome),
    reason: z.enum(EMcpTaskEndReason).optional(),
    text: z.string(),
  }),
  ...podEventSchemas,
  z.object({
    type: z.literal('session-archived'),
    bySessionId: z.string().min(1),
    byTitle: z.string().optional(),
  }),
  z.object({
    type: z.literal('turn-failed'),
    message: z.string(),
    modelId: z.string().optional(),
    providerId: z.string().optional(),
  }),
  z.looseObject({ type: z.literal('code-quality-reviewed') }),
  z.object({
    type: z.literal('loop-watch-verdict'),
    consulted: z.boolean(),
    looping: z.boolean(),
    probability: z.number().min(0).max(1).optional(),
    loopStartSeq: z.number().int().positive().optional(),
    steps: z.number().int().nonnegative(),
    fault: z.string().optional(),
  }),
  ...workspaceEventSchemas,
  z.object({
    type: z.literal('rotation-pending'),
    agents: z
      .array(
        z.object({
          agentId: z.string().min(1),
          agentType: z.string().optional(),
          intent: z.string().optional(),
        }),
      )
      .min(1),
    auto: z.object({ percent: z.number().int().min(0).max(100) }).optional(),
    instructions: z.string().optional(),
    inboxId: z.number().int().min(1).optional(),
  }),
  z.object({
    type: z.literal('rotated'),
    handoff: z.string(),
    instructions: z.string().optional(),
    auto: z.object({ percent: z.number().int().min(0).max(100) }).optional(),
    inboxId: z.number().int().min(1).optional(),
  }),
  z.object({
    type: z.literal('parked'),
    reason: z.string(),
    turnRunning: z.boolean(),
    childrenRunning: z.number().int().nonnegative(),
    shellsRunning: z.number().int().nonnegative(),
    servicesRunning: z.number().int().nonnegative(),
    clientsAttached: z.number().int().nonnegative(),
  }),
  z.object({
    type: z.literal('operator-input-requested'),
    requestId: z.string().min(1),
    description: z.string(),
    url: z.string().optional(),
    path: z.string(),
  }),
  z.object({
    type: z.literal('operator-input-resolved'),
    requestId: z.string().min(1),
    outcome: z.enum(EOperatorInputOutcome),
    bytes: z.number().int().nonnegative().optional(),
  }),
  z.object({
    type: z.literal('history-compacted'),
    anchor: z.enum(ECompactionAnchor),
    fromSeq: z.number().int().positive(),
    throughSeq: z.number().int().positive(),
    summary: z.string(),
    replaced: z.number().int().nonnegative(),
    usage: stepUsageSchema.optional(),
    auto: z.boolean().optional(),
  }),
  z.object({ type: z.literal('permission-revoked'), grantId: z.string().min(1) }),
  z.object({
    type: z.literal('tldr-written'),
    anchorSeq: z.number().int().positive(),
    throughSeq: z.number().int().positive(),
    text: z.string(),
    modelId: z.string(),
    status: z.enum(ETldrStatus).optional(),
  }),
  ...agentEventSchemas,
  ...shellEventSchemas,
  ...prEventSchemas,
  z.object({
    type: z.literal('resume-marked'),
    point: z.enum([EResumePoint.Clean, EResumePoint.ToolInterrupted]),
    discards: z.array(resumeDiscardSchema),
    callIds: z.array(z.string().min(1)),
    inboxId: z.number().int().min(1).optional(),
  }),
  z.object({
    type: z.literal('command-applied'),
    inboxId: z.number().int().min(1),
    name: z.string(),
  }),
  ...runEventSchemas,
  diagramRepairedSchema,
  ...policyEventSchemas,
  subscriptionCreatedSchema,
  subscriptionChangedSchema,
  subscriptionEndedSchema,
  z.object({ type: z.literal('run-failed'), failure: runFailureSchema }),
  z.object({
    type: z.literal('run-failure-dismissed'),
    failureSeq: z.number().int().nonnegative(),
  }),
  z.object({ type: z.literal('model-waiting'), waiting: waitingForModelSchema }),
  z.object({
    type: z.literal('model-wait-cleared'),
    episode: waitEpisodeRefSchema,
    cause: modelWaitCauseSchema,
  }),
])

export const eventBodySchema: z.ZodType<EventBody> = coreEventBodySchema

export const CORE_EVENT_TYPES: ReadonlySet<string> = new Set(
  coreEventBodySchema.options.map((option) => option.shape.type.value),
)
