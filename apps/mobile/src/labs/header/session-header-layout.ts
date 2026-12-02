import { z } from 'zod'

import type { SyncKv } from '../../storage/sync-kv'

export const SESSION_HEADER_LAYOUT_KEY = 'session-header-layout'

export enum ESessionHeaderLayout {
  Native = 'native',
  Inline = 'inline',
  Stretched = 'stretched',
  Measured = 'measured',
}

export const sessionHeaderLayouts = Object.values(ESessionHeaderLayout)

const layoutSchema = z.enum(ESessionHeaderLayout)

const DEFAULT_LAYOUT = ESessionHeaderLayout.Stretched

export const sessionHeaderLayoutOf = (raw: string | null): ESessionHeaderLayout => {
  if (raw === null) return DEFAULT_LAYOUT
  const parsed = layoutSchema.safeParse(raw)
  return parsed.success ? parsed.data : DEFAULT_LAYOUT
}

type Listener = () => void

export type SessionHeaderLayoutStore = {
  get: () => ESessionHeaderLayout
  set: (layout: ESessionHeaderLayout) => void
  subscribe: (listener: Listener) => () => void
}

export const createSessionHeaderLayoutStore = ({
  kv,
}: {
  kv: SyncKv
}): SessionHeaderLayoutStore => {
  const listeners = new Set<Listener>()
  let snapshot: { raw: string | null; layout: ESessionHeaderLayout } | undefined

  const get = (): ESessionHeaderLayout => {
    const raw = kv.get(SESSION_HEADER_LAYOUT_KEY)
    if (snapshot?.raw === raw) return snapshot.layout
    snapshot = { raw, layout: sessionHeaderLayoutOf(raw) }
    return snapshot.layout
  }

  return {
    get,
    set: (layout) => {
      if (get() === layout) return
      kv.set({ key: SESSION_HEADER_LAYOUT_KEY, value: layout })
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
