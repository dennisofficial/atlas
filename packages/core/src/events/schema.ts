import { z } from 'zod'

import { jsonValueSchema } from '../json/schema'

import { attachmentSchema } from '../attachments/attachment-schema'
import { diagramRepairedSchema } from '../diagrams/diagram-body'
import { EExecutionLocation } from '../execution/location'
import { EFinishReason } from '../stream/chunk'
import { ETldrStatus } from '../tldr/status'
import { ESetupPhase } from '../workspace/setup-notice'
import {
  EAssistantPlaceholder,
  ECompactionAnchor,
  EDecision,
  ELocationChangeCause,
  EMessageOrigin,
  EOperatorInputOutcome,
  EResumePoint,
  EWorktreeExit,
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
  toolResultPartSchema,
} from './part-schema'
import { agentEventSchemas } from './agent-schema'
import { policyEventSchemas } from './policy-schema'
import { prEventSchemas } from './pr-schema'
import { runEventSchemas } from './run-schema'
import { oomMemorySchema, shellEventSchemas } from './shell-schema'
import { EOomScope } from '../pod/pod-oom'
import { EPodResizeNotice } from '../pod/pod-resize-notice'
import { runFailureSchema } from './run-failure'
import { threadIdSchema, callIdSchema, eventIdSchema, runIdSchema } from './ids'
import {
  codeQualityReviewedSchema,
  qualityAssessmentSchema,
  qualityFindingSchema,
  qualityScopeIdentitySchema,
} from '../quality/schema'
import {
  modelWaitCauseSchema,
  waitEpisodeRefSchema,
  waitingForModelSchema,
} from '../model-recovery/waiting'
import { EQualityReviewStatus, EQualitySkipReason } from '../quality/policy'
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
    sender: z.object({ session: z.string().min(1) }).optional(),
    via: z.enum(EMessageOrigin).optional(),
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
  // Zod 4 requires a z.unknown() key to be present, where Zod 3 inferred it optional. A tool call or
  // result whose input or output is undefined loses the key to JSON.stringify, so both must say .optional()
  // or the stored row stops decoding.
  z.object({
    type: z.literal('tool-called'),
    callId: callIdSchema,
    name: z.string(),
    input: z.unknown().optional(),
    ordinal: z.number().int().nonnegative(),
    precedingParts: z.number().int().nonnegative().optional(),
    cwd: z.string().optional(),
    usage: stepUsageSchema.optional(),
  }),
  z.object({
    type: z.literal('tool-dispatched'),
    callId: callIdSchema,
    name: z.string(),
    bootId: z.string().min(1).optional(),
    detached: z.literal(true).optional(),
  }),
  z.object({
    type: z.literal('tool-parked'),
    callId: callIdSchema,
    name: z.string(),
    request: jsonValueSchema.optional(),
  }),
  z.object({
    type: z.literal('tool-result'),
    callId: callIdSchema,
    name: z.string(),
    output: z.unknown().optional(),
    modelText: z.string().optional(),
    modelParts: z.array(toolResultPartSchema).optional(),
    error: z.object({ message: z.string() }).optional(),
    interrupted: z.boolean().optional(),
    discoveredTools: z.array(z.string()).optional(),
    qualityReviews: z.array(codeQualityReviewedSchema).optional(),
    usage: stepUsageSchema.optional(),
  }),
  z.object({
    type: z.literal('tool-denied'),
    callId: callIdSchema,
    name: z.string(),
    reason: z.string(),
    interrupted: z.boolean().optional(),
  }),
  z.object({
    type: z.literal('approval-requested'),
    callId: callIdSchema,
    reason: z.string(),
  }),
  z.object({
    type: z.literal('approval-answered'),
    callId: callIdSchema,
    decision: z.enum(EDecision),
    editedInput: z.unknown().optional(),
  }),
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
  z.object({ type: z.literal('mcp-sign-in-granted'), server: z.string().min(1) }),
  z.object({
    type: z.literal('pod-ran-out-of-memory'),
    incidentId: z.string().min(1),
    scope: z.enum(EOomScope),
    command: z.string().min(1).optional(),
    processes: z.number().int().positive(),
    memory: oomMemorySchema,
  }),
  z.object({
    type: z.literal('pod-resize-started'),
    vcpus: z.number().int().positive(),
    memoryGb: z.number().int().positive(),
    diskGb: z.number().int().positive().optional(),
    generation: z.number().int().nonnegative(),
  }),
  z.object({
    type: z.literal('pod-resized'),
    vcpus: z.number().int().positive(),
    memoryGb: z.number().int().positive(),
    diskGb: z.number().int().positive().optional(),
    generation: z.number().int().nonnegative(),
    outcome: z.enum(EPodResizeNotice),
    error: z.string().optional(),
  }),
  z.object({
    type: z.literal('session-archived'),
    bySessionId: z.string().min(1),
    byTitle: z.string().optional(),
  }),
  z.object({
    type: z.literal('sandbox-setup-reported'),
    text: z.string(),
    failed: z.boolean(),
    phase: z.enum(ESetupPhase).optional(),
  }),
  z.object({
    type: z.literal('turn-failed'),
    message: z.string(),
    modelId: z.string().optional(),
    providerId: z.string().optional(),
  }),
  z.object({
    type: z.literal('code-quality-reviewed'),
    callId: callIdSchema,
    workspaceNamespace: z.string().min(1),
    path: z.string().min(1),
    scope: qualityScopeIdentitySchema.optional(),
    beforeHash: z.string().nullable(),
    afterHash: z.string().nullable(),
    status: z.enum(EQualityReviewStatus),
    reason: z.enum(EQualitySkipReason).optional(),
    detail: z.string().optional(),
    assessments: z.array(qualityAssessmentSchema),
    findings: z.array(qualityFindingSchema),
    durationMs: z.number().nonnegative(),
    requestedModel: z.string().min(1).optional(),
    resolvedModel: z.string().min(1).optional(),
    evidencePath: z.string().min(1).optional(),
  }),
  z.object({
    type: z.literal('loop-watch-verdict'),
    consulted: z.boolean(),
    looping: z.boolean(),
    probability: z.number().min(0).max(1).optional(),
    loopStartSeq: z.number().int().positive().optional(),
    steps: z.number().int().nonnegative(),
    fault: z.string().optional(),
  }),
  z.object({
    type: z.literal('worktree-entered'),
    path: z.string().min(1),
    branch: z.string().min(1),
    base: z.string().min(1).optional(),
    adopted: z.boolean().optional(),
  }),
  z.object({
    type: z.literal('worktree-exited'),
    path: z.string().min(1),
    action: z.enum(EWorktreeExit),
    returnTo: z.string().min(1).optional(),
  }),
  z.object({
    type: z.literal('location-changed'),
    from: z.enum(EExecutionLocation),
    to: z.enum(EExecutionLocation),
    cwd: z.string().min(1).optional(),
    remoteUrl: z.string().min(1).nullable().optional(),
    branch: z.string().min(1).nullable().optional(),
    cause: z.enum(ELocationChangeCause).optional(),
  }),
  z.object({
    type: z.literal('rotation-pending'),
    agents: z
      .array(
        z.object({
          agentId: z.string().min(1),
          agentType: z.string().min(1).optional(),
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
    handoff: z.string().min(1),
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
    path: z.string().min(1),
  }),
  z.object({
    type: z.literal('operator-input-resolved'),
    requestId: z.string().min(1),
    outcome: z.enum(EOperatorInputOutcome),
    bytes: z.number().int().nonnegative().optional(),
  }),
  z.object({
    type: z.literal('directory-changed'),
    path: z.string().min(1),
    repo: z.string().min(1).nullable().optional(),
  }),
  z.object({
    type: z.literal('checkout-observed'),
    path: z.string().min(1),
    branch: z.string().min(1).nullable(),
    detached: z.boolean(),
  }),
  z.object({
    type: z.literal('history-compacted'),
    anchor: z.enum(ECompactionAnchor),
    fromSeq: z.number().int().positive(),
    throughSeq: z.number().int().positive(),
    summary: z.string(),
    replaced: z.number().int().nonnegative(),
  }),
  z.object({ type: z.literal('permission-revoked'), grantId: z.string().min(1) }),
  z.object({
    type: z.literal('tldr-written'),
    anchorSeq: z.number().int().positive(),
    throughSeq: z.number().int().positive(),
    text: z.string().min(1),
    modelId: z.string().min(1),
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
    name: z.string().min(1),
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
