import {
  EStreamBrowser,
  EStreamCacheOutcome,
  EStreamSurface,
  streamCacheStoreSchema,
} from '@dltech/atlas-protocol'
import { z } from 'zod'

export const sessionStreamFollowInputSchema = z
  .strictObject({
    sessionId: z.string().min(1),
    threadId: z.string().min(1).optional(),
    protocolVersion: z.number().int().min(1).optional(),
    surface: z.enum(EStreamSurface).optional(),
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
  .refine((input) => input.afterHash === undefined || input.afterSeq !== undefined, {
    message: 'afterHash requires afterSeq',
    path: ['afterHash'],
  })

export type SessionStreamFollowInput = z.infer<typeof sessionStreamFollowInputSchema>
