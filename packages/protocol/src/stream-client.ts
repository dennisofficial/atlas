import { z } from 'zod'

import {
  EStreamBrowser,
  EStreamCacheOutcome,
  EStreamSubscribeKind,
  EStreamSurface,
  STREAM_PROTOCOL_MIN_VERSION,
} from './stream-constants'

export const streamCacheStoreSchema = z
  .string()
  .regex(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/)
  .optional()
  .catch(undefined)

const subscribeSessionSchema = z
  .strictObject({
    type: z.literal('subscribe'),
    id: z.string().min(1),
    kind: z.literal(EStreamSubscribeKind.Session),
    sessionId: z.string().min(1),
    threadId: z.string().min(1).optional(),
    browser: z.enum(EStreamBrowser).optional(),
    cache: z.enum(EStreamCacheOutcome).optional(),
    cacheStore: streamCacheStoreSchema,
    hydrateMs: z.number().int().min(0).optional(),
    writeFailures: z.number().int().min(0).optional(),
    degraded: z.boolean().optional(),
    skippedEvents: z.number().int().min(0).optional(),
    unreadableBase: z.number().int().min(0).optional(),
    writeError: z.string().max(64).optional(),
    hydrateError: z.string().max(64).optional(),
    afterSeq: z.number().int().min(0).optional(),
    afterHash: z.string().min(1).optional(),
    tailViewVersion: z.number().int().min(1).optional(),
    tailViewKey: z.string().min(1).optional(),
  })
  .refine((m) => m.afterHash === undefined || m.afterSeq !== undefined, {
    message: 'afterHash requires afterSeq',
    path: ['afterHash'],
  })

const subscribeSessionsSchema = z.strictObject({
  type: z.literal('subscribe'),
  id: z.string().min(1),
  kind: z.literal(EStreamSubscribeKind.Sessions),
  projectId: z.string().min(1).optional(),
})

export const streamSubscribeSchema = z.discriminatedUnion('kind', [
  subscribeSessionSchema,
  subscribeSessionsSchema,
])

export const streamClientMessageSchema = z.discriminatedUnion('type', [
  z.strictObject({
    type: z.literal('hello'),
    v: z.number().int().min(STREAM_PROTOCOL_MIN_VERSION),
    token: z.string().min(1),
    surface: z.enum(EStreamSurface).optional(),
  }),
  streamSubscribeSchema,
  z.strictObject({ type: z.literal('unsubscribe'), id: z.string().min(1) }),
  z.strictObject({ type: z.literal('resnap'), id: z.string().min(1) }),
  z.strictObject({ type: z.literal('ping') }),
])

export type StreamClientMessage = z.infer<typeof streamClientMessageSchema>
