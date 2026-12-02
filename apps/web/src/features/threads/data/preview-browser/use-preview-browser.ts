'use client'

import { useCallback, useEffect, useSyncExternalStore } from 'react'

import { sessionBrowserApi } from '@/features/sessions/data/session-browser-api'

import { freshBrowser, type BrowserState } from './browser-model'
import { createBrowserStore, type BrowserChange, type BrowserStore } from './browser-store'
import {
  createBrowserSync,
  EBrowserSyncStatus,
  type BrowserSync,
  type BrowserSyncStatus,
} from './browser-sync'

const readStorage = (): Storage | undefined => {
  try {
    return typeof window === 'undefined' ? undefined : window.localStorage
  } catch {
    return undefined
  }
}

let held: BrowserStore | undefined

const syncs = new Map<string, BrowserSync>()

const storeOf = (): BrowserStore => {
  held ??= createBrowserStore({ storage: readStorage() })
  return held
}

const syncOf = (threadId: string): BrowserSync => {
  const existing = syncs.get(threadId)
  if (existing !== undefined) return existing
  const sync = createBrowserSync({
    sessionId: threadId,
    api: sessionBrowserApi,
    read: () => storeOf().read(threadId),
    apply: (state) => storeOf().set({ threadId, state }),
    dirty: {
      read: () => storeOf().isDirty(threadId),
      write: (dirty) => storeOf().setDirty({ threadId, dirty }),
    },
  })
  syncs.set(threadId, sync)
  return sync
}

export const updatePreviewBrowser = (args: {
  threadId: string
  change: BrowserChange
  observed?: boolean
}): BrowserState => {
  const store = storeOf()
  const before = store.read(args.threadId)
  const next = store.update({ threadId: args.threadId, change: args.change })
  if (next !== before) {
    const sync = syncOf(args.threadId)
    if (args.observed === true) sync.observe(next)
    else sync.change(next)
  }
  return next
}

export const resetPreviewBrowsers = (): void => {
  for (const sync of syncs.values()) sync.dispose()
  syncs.clear()
  held = undefined
}

const subscribe = (listener: () => void) => storeOf().subscribe(listener)

const SERVER_STATE: BrowserState = freshBrowser()
const SERVER_ALL: Record<string, BrowserState> = {}
const SERVER_STATUS: BrowserSyncStatus = EBrowserSyncStatus.Idle

export function usePreviewBrowser(threadId: string) {
  const state = useSyncExternalStore(
    subscribe,
    () => storeOf().read(threadId),
    () => SERVER_STATE,
  )
  const syncStatus = useSyncExternalStore(
    useCallback((listener: () => void) => syncOf(threadId).subscribe(listener), [threadId]),
    () => syncOf(threadId).status(),
    () => SERVER_STATUS,
  )
  const update = useCallback(
    (change: BrowserChange) => updatePreviewBrowser({ threadId, change }),
    [threadId],
  )
  const retrySync = useCallback(() => syncOf(threadId).retry(), [threadId])
  useEffect(() => {
    const sync = syncOf(threadId)
    sync.start()
    const handlePageHide = () => {
      void sync.flush()
    }
    window.addEventListener('pagehide', handlePageHide)
    return () => {
      window.removeEventListener('pagehide', handlePageHide)
      void sync.flush()
    }
  }, [threadId])
  return { state, update, syncStatus, retrySync }
}

export function useAllPreviewBrowsers(): Record<string, BrowserState> {
  return useSyncExternalStore(
    subscribe,
    () => storeOf().readAll(),
    () => SERVER_ALL,
  )
}
