import {
  dictationAvailabilityReplySchema,
  type DictationAvailabilityReply,
} from '@dltech/atlas-wire/web'

import type { SyncKv } from '../../../storage/sync-kv'
import { warmCacheOf, type WarmCache } from '../../../storage/warm-cache'

export type DictationAvailability = DictationAvailabilityReply

export const dictationAvailabilityCacheOf = ({
  kv,
  userId,
}: {
  kv: SyncKv
  userId: string | undefined
}): WarmCache<DictationAvailability> | undefined =>
  userId === undefined
    ? undefined
    : warmCacheOf({
        kv,
        key: `dictation-availability:${userId}`,
        schema: dictationAvailabilityReplySchema,
      })

export const initialDictationAvailabilityOf = (
  cache: WarmCache<DictationAvailability> | undefined,
): boolean => cache?.read()?.available ?? false
