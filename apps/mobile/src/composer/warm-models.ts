import { modelsResponseSchema, type ModelsResponse } from '@dltech/atlas-wire/web'

import { deviceSyncKv } from '../storage/device-sync-kv'
import { WARM_DATABASE, warmCacheOf, type WarmCache } from '../storage/warm-cache'

export const warmModelsOf = (userId: string | undefined): WarmCache<ModelsResponse> | undefined =>
  userId === undefined
    ? undefined
    : warmCacheOf({
        kv: deviceSyncKv({ database: WARM_DATABASE }),
        key: `models:${userId}`,
        schema: modelsResponseSchema,
      })
