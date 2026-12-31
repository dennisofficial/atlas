import { z } from 'zod'

import { agentModelSchema } from '../agents/agent-model'
import { EAgentRestart } from '../agents/restart'
import { EAgentStart } from '../agents/start'
import { EAgentStatus } from '../agents/status'
import { attachmentSchema } from '../attachments/attachment-schema'
import { filesChangedSchema } from '../diff/files-changed'
import { EKilledBy } from '../shells/status'
import { EModelFallbackReason } from './agent-body'
import { threadIdSchema } from './ids'
import { ERunFailureKind, runFailureSchema } from './run-failure'
import { noticeStampSchema } from './notice-stamp-schema'

export const agentEventSchemas = [
  z.object({
    type: z.literal('agent-spawned'),
    agentId: threadIdSchema,
    agentType: z.string(),
    intent: z.string(),
    mode: z.enum(EAgentStart),
    group: z.string().optional(),
    callId: z.string().min(1).optional(),
    model: agentModelSchema.optional(),
    worktree: z
      .object({
        path: z.string(),
        branch: z.string(),
        base: z.string().optional(),
        adopted: z.boolean().optional(),
      })
      .optional(),
  }),
  z.object({
    type: z.literal('agent-ended'),
    agentId: threadIdSchema,
    agentType: z.string(),
    intent: z.string(),
    status: z.enum(EAgentStatus),
    killedBy: z.enum(EKilledBy).optional(),
    failureCause: z.string().optional(),
    failureKind: z.enum(ERunFailureKind).catch(ERunFailureKind.Other).optional(),
    failure: runFailureSchema.optional(),
    prose: z.string(),
    attachments: z.array(attachmentSchema).optional(),
    turns: z.number().int().nonnegative(),
    toolCalls: z.number().int().nonnegative(),
    filesChanged: filesChangedSchema.optional(),
    relayed: z.boolean().optional(),
    held: z.boolean().optional(),
    leftServices: z.array(z.string()).optional(),
    notice: noticeStampSchema.optional(),
  }),
  z.object({
    type: z.literal('agent-restarted'),
    agentId: threadIdSchema,
    agentType: z.string(),
    intent: z.string(),
    via: z.enum(EAgentRestart),
  }),
  z.object({
    type: z.literal('agent-model-set'),
    agentId: threadIdSchema,
    model: agentModelSchema,
  }),
  z.object({
    type: z.literal('agent-files-changed'),
    agentId: threadIdSchema,
    filesChanged: filesChangedSchema,
  }),
  z.object({
    type: z.literal('agent-reported'),
    agentId: threadIdSchema,
    agentType: z.string(),
    intent: z.string(),
    prose: z.string(),
    senderSessionId: z.string().min(1).optional(),
    attachments: z.array(attachmentSchema).optional(),
    notice: noticeStampSchema.optional(),
  }),
  z.object({
    type: z.literal('model-fell-back'),
    role: z.string(),
    agentId: threadIdSchema.optional(),
    from: z.object({ ref: z.string(), label: z.string() }),
    to: z.object({ ref: z.string(), label: z.string() }),
    reason: z.enum(EModelFallbackReason),
  }),
] as const
