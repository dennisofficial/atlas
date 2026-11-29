import type { z } from 'zod'

import type { SyncKv } from './sync-kv'

export const WARM_DATABASE = 'atlas-warm'

export type WarmCache<T> = {
  read: () => T | undefined
  write: (value: T) => void
}

export const warmCacheOf = <T>(args: {
  kv: SyncKv
  key: string
  schema: z.ZodType<T>
}): WarmCache<T> => ({
  read: () => {
    const raw = args.kv.get(args.key)
    if (raw === null) return undefined
    try {
      const parsed = args.schema.safeParse(JSON.parse(raw))
      return parsed.success ? parsed.data : undefined
    } catch {
      return undefined
    }
  },
  write: (value) => args.kv.set({ key: args.key, value: JSON.stringify(value) }),
})
