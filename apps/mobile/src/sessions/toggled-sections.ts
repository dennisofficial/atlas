import { z } from 'zod'

import type { SyncKv } from '../storage/sync-kv'

export const TOGGLED_SECTIONS_KEY = 'toggled-sections'
export const TOGGLED_SECTIONS_LIMIT = 200

const keysSchema = z.array(z.string())

const keysOf = (raw: string | null): string[] => {
  if (raw === null) return []
  try {
    const parsed = keysSchema.safeParse(JSON.parse(raw))
    return parsed.success ? parsed.data : []
  } catch {
    return []
  }
}

type Listener = () => void

export type ToggledSectionsStore = {
  get: () => ReadonlySet<string>
  toggle: (key: string) => void
  subscribe: (listener: Listener) => () => void
}

export const createToggledSectionsStore = ({
  kv,
  key: storageKey = TOGGLED_SECTIONS_KEY,
}: {
  kv: SyncKv
  key?: string
}): ToggledSectionsStore => {
  const listeners = new Set<Listener>()
  let snapshot: { raw: string | null; keys: ReadonlySet<string> } | undefined

  const get = (): ReadonlySet<string> => {
    const raw = kv.get(storageKey)
    if (snapshot?.raw === raw) return snapshot.keys
    snapshot = { raw, keys: new Set(keysOf(raw)) }
    return snapshot.keys
  }

  return {
    get,
    toggle: (key) => {
      const current = get()
      const others = [...current].filter((held) => held !== key)
      const next = current.has(key) ? others : [...others, key]
      kv.set({
        key: storageKey,
        value: JSON.stringify(next.slice(-TOGGLED_SECTIONS_LIMIT)),
      })
      for (const listener of listeners) listener()
    },
    subscribe: (listener) => {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
  }
}
