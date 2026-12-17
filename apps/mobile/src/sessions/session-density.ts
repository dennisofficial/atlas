import { ESidebarDensity, sidebarDensityOf } from '@dltech/atlas-client/stream'

import type { SyncKv } from '../storage/sync-kv'

export const SESSION_DENSITY_KEY = 'sidebar-density'

type Listener = () => void

export type SessionDensityStore = {
  get: () => ESidebarDensity
  set: (density: ESidebarDensity) => void
  subscribe: (listener: Listener) => () => void
}

export const createSessionDensityStore = ({ kv }: { kv: SyncKv }): SessionDensityStore => {
  const listeners = new Set<Listener>()
  const get = () => sidebarDensityOf(kv.get(SESSION_DENSITY_KEY))
  return {
    get,
    set: (density) => {
      if (get() === density) return
      kv.set({ key: SESSION_DENSITY_KEY, value: density })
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

export const nextSessionDensityOf = (density: ESidebarDensity): ESidebarDensity =>
  density === ESidebarDensity.Compact ? ESidebarDensity.Comfortable : ESidebarDensity.Compact
