import {
  attachmentSchema,
  EAttachmentStore,
  MAX_MESSAGE_UPLOADS,
  saidUploadSchema,
} from '@dltech/atlas-core'
import { z } from 'zod'

import { sessionPostMediaListSchema } from './media'

export const sessionListInputSchema = z.strictObject({
  projectId: z.string().min(1).optional(),
  sessionId: z.string().min(1).optional(),
  archivedOnly: z.boolean().optional(),
  search: z.string().trim().max(400).optional(),
  after: z.strictObject({ createdAt: z.iso.datetime(), sessionId: z.string().min(1) }).optional(),
  limit: z.number().int().min(1).max(100).optional(),
})

const storedAttachmentSchema = attachmentSchema.refine(
  (attachment) => attachment.content.store !== EAttachmentStore.Inline,
  'a posted attachment is an upload or stored media',
)

const messageDraftFields = {
  text: z.string().max(1_000_000),
  clientId: z.string().min(1).max(200).optional(),
  media: sessionPostMediaListSchema.optional(),
  uploads: z.array(saidUploadSchema).max(MAX_MESSAGE_UPLOADS).optional(),
  attachments: z.array(storedAttachmentSchema).max(MAX_MESSAGE_UPLOADS).optional(),
}

type MessageDraftShape = {
  text: string
  media?: readonly unknown[] | undefined
  uploads?: readonly unknown[] | undefined
  attachments?: readonly unknown[] | undefined
}

const hasMessageContent = (input: MessageDraftShape): boolean =>
  input.text.trim().length > 0 ||
  (input.media?.length ?? 0) > 0 ||
  (input.uploads?.length ?? 0) > 0 ||
  (input.attachments?.length ?? 0) > 0

const withinAttachmentLimit = (input: MessageDraftShape): boolean =>
  (input.media?.length ?? 0) + (input.uploads?.length ?? 0) + (input.attachments?.length ?? 0) <=
  MAX_MESSAGE_UPLOADS

export const messageDraftSchema = z
  .strictObject(messageDraftFields)
  .refine(hasMessageContent, 'a message needs text or an attachment')
  .refine(withinAttachmentLimit, `a message carries at most ${MAX_MESSAGE_UPLOADS} attachments`)

export const sessionPostInputSchema = z
  .strictObject({
    sessionId: z.string().min(1),
    ...messageDraftFields,
    sentAt: z.string().min(1).optional(),
  })
  .refine(hasMessageContent, 'a message needs text or an attachment')
  .refine(withinAttachmentLimit, `a message carries at most ${MAX_MESSAGE_UPLOADS} attachments`)

export const sessionCreateInputSchema = z.strictObject({
  projectId: z.string().min(1).nullish(),
  title: z.string().optional(),
  model: z.string().min(1).optional(),
  effort: z.string().min(1).optional(),
  fast: z.boolean().optional(),
  firstMessage: messageDraftSchema.optional(),
})

export const sessionEventsInputSchema = z.strictObject({
  sessionId: z.string().min(1),
  threadId: z.string().min(1).optional(),
  afterSeq: z.number().int().min(0).optional(),
  limit: z.number().int().min(1).max(1000).optional(),
  maxBytes: z.number().int().min(1).max(3_000_000).optional(),
})

export const sessionBlobInputSchema = z.strictObject({
  sessionId: z.string().min(1),
  hash: z.string().min(1),
  offset: z.number().int().min(0).optional(),
  length: z.number().int().min(1).max(2_000_000).optional(),
})

export const sessionWithdrawInputSchema = z.strictObject({
  sessionId: z.string().min(1),
  inboxId: z.number().int().min(1),
})

export const sessionArchiveInputSchema = z.strictObject({
  sessionId: z.string().min(1),
  archived: z.boolean(),
})

export const sessionMarkReadInputSchema = z.strictObject({
  sessionId: z.string().min(1),
  seq: z.number().int().min(0),
})

export const sessionStatusInputSchema = z.strictObject({
  sessionId: z.string().min(1),
})

export type SessionCreateInput = z.infer<typeof sessionCreateInputSchema>
export type SessionMessageDraft = z.infer<typeof messageDraftSchema>
export type SessionListInput = z.infer<typeof sessionListInputSchema>
export type SessionPostInput = z.infer<typeof sessionPostInputSchema>
export type SessionEventsInput = z.infer<typeof sessionEventsInputSchema>
export type SessionBlobInput = z.infer<typeof sessionBlobInputSchema>
export type SessionWithdrawInput = z.infer<typeof sessionWithdrawInputSchema>
export type SessionArchiveInput = z.infer<typeof sessionArchiveInputSchema>
export type SessionMarkReadInput = z.infer<typeof sessionMarkReadInputSchema>
export type SessionStatusInput = z.infer<typeof sessionStatusInputSchema>

export {
  inboxFileSchema,
  inboxMessageSchema,
  inboxTextFileSchema,
  type InboxFile,
  type InboxMessage,
  type InboxTextFile,
} from './inbox-message'

export const INBOX_KIND_MESSAGE = 'message'
