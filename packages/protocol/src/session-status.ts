import { attachmentSchema, ESessionStatus, saidUploadSchema } from '@dltech/atlas-core'
import { z } from 'zod'

import { sessionCommandRowSchema } from './command-row'
import { inboxMediaSchema } from './media'
import { podPowerSchema, sessionSandboxStatusSchema } from './session-summary'

export enum ECredentialSource {
  Byok = 'byok',
  Platform = 'platform',
}

export const sessionPostOutputSchema = z.strictObject({ inboxId: z.number().int().min(1) })

export const sessionEventsOutputSchema = z.strictObject({
  events: z.array(z.record(z.string(), z.unknown())),
  next: z.number().int().min(1).optional(),
})

export const sessionBlobOutputSchema = z.strictObject({
  size: z.number().int().min(0),
  offset: z.number().int().min(0),
  bytes: z.string(),
})

export const sessionLeaseSchema = z.strictObject({
  epoch: z.number().int().min(0),
  holderHostId: z.number().int().nullable(),
  live: z.boolean(),
})

export const QUEUED_MESSAGES_LIMIT = 20

export const sessionQueuedMessageSchema = z.strictObject({
  inboxId: z.number().int().min(1),
  text: z.string(),
  clientId: z.string().min(1).optional(),
  postedAt: z.string().min(1),
  media: z.array(inboxMediaSchema).optional(),
  uploads: z.array(saidUploadSchema).optional(),
  attachments: z.array(attachmentSchema).optional(),
})

export const EWithdrawRefusal = {
  AlreadyConsumed: 'already-consumed',
  Unknown: 'unknown',
} as const

export const sessionWithdrawOutputSchema = z.discriminatedUnion('ok', [
  z.strictObject({ ok: z.literal(true) }),
  z.strictObject({
    ok: z.literal(false),
    reason: z.enum([EWithdrawRefusal.AlreadyConsumed, EWithdrawRefusal.Unknown]),
  }),
])

export const sessionArchiveOutputSchema = z.strictObject({ archivedAt: z.string().nullable() })

export const sessionMarkReadOutputSchema = z.strictObject({
  readSeq: z.number().int().min(0),
})

export const podShapeSchema = z.strictObject({
  vcpus: z.number().int().min(1),
  memoryGb: z.number().int().min(1),
})

export type PodShapeOutput = z.infer<typeof podShapeSchema>

export const podShapeViewSchema = z.strictObject({
  vcpus: z.number().int().min(1),
  memoryGb: z.number().int().min(1).nullable(),
})

export type PodShapeViewOutput = z.infer<typeof podShapeViewSchema>

export const podSizingOutputSchema = z.strictObject({
  cap: z.number().int().min(1),
  offered: z.array(podShapeSchema),
  unavailable: z.array(z.strictObject({ shape: podShapeSchema, reason: z.string().min(1) })),
})

export const sessionStatusOutputSchema = z.strictObject({
  state: z.enum(ESessionStatus),
  reason: z.string().optional(),
  since: z.string().optional(),
  setupRunning: z.boolean().optional(),
  lease: sessionLeaseSchema,
  sandbox: sessionSandboxStatusSchema.nullable().optional(),
  credentialSource: z.enum(ECredentialSource).optional(),
  queued: z.array(sessionQueuedMessageSchema).optional(),
  commands: z.array(sessionCommandRowSchema).optional(),
  pod: z
    .strictObject({
      shape: podShapeViewSchema.optional(),
      desiredShape: podShapeSchema.optional(),
      desiredVcpus: z.number().int().min(1).optional(),
      actualVcpus: z.number().int().min(1).optional(),
      diskGb: z.number().int().min(1).optional(),
      phase: z.enum(['steady', 'resizing', 'waiting', 'failed']),
      error: z.string().optional(),
      power: podPowerSchema.optional(),
      sizing: podSizingOutputSchema.optional(),
    })
    .optional(),
})

export type SessionPostOutput = z.infer<typeof sessionPostOutputSchema>
export type SessionEventsOutput = z.infer<typeof sessionEventsOutputSchema>
export type SessionBlobOutput = z.infer<typeof sessionBlobOutputSchema>
export type SessionLeaseView = z.infer<typeof sessionLeaseSchema>
export type SessionQueuedMessage = z.infer<typeof sessionQueuedMessageSchema>
export type SessionWithdrawOutput = z.infer<typeof sessionWithdrawOutputSchema>
export type SessionArchiveOutput = z.infer<typeof sessionArchiveOutputSchema>
export type SessionMarkReadOutput = z.infer<typeof sessionMarkReadOutputSchema>
export type SessionStatusOutput = z.infer<typeof sessionStatusOutputSchema>
