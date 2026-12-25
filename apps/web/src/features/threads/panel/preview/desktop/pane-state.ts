'use client'

import { useCallback, useSyncExternalStore } from 'react'

import type { PaneEventState, PaneHistory } from './pane-events'

export type PaneStateRecord = {
  url: string
  title: string
  favicon?: string | null | undefined
  loading: boolean
  canGoBack: boolean
  canGoForward: boolean
  history: PaneHistory
  error: string | null
  crashed: boolean
}

const records = new Map<string, PaneStateRecord>()
const listeners = new Set<() => void>()

export const EMPTY_PANE_STATES: ReadonlyMap<string, PaneStateRecord> = new Map()
let snapshot: ReadonlyMap<string, PaneStateRecord> = EMPTY_PANE_STATES

const notify = (): void => {
  snapshot = new Map(records)
  for (const listener of [...listeners]) listener()
}

const recordOf = (event: PaneEventState): PaneStateRecord => ({
  url: event.url,
  title: event.title,
  favicon: event.favicon,
  loading: event.loading,
  canGoBack: event.canGoBack,
  canGoForward: event.canGoForward,
  history: event.history,
  error: event.error,
  crashed: event.crashed,
})

export function applyPaneState(event: PaneEventState): void {
  records.set(event.id, recordOf(event))
  notify()
}

export function removePaneState(id: string): void {
  if (!records.delete(id)) return
  notify()
}

export const paneStateOf = (id: string): PaneStateRecord | undefined => records.get(id)

export function resetPaneStates(): void {
  records.clear()
  notify()
}

export function subscribePaneState(listener: () => void): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

const NO_STATE = (): undefined => undefined
const readStates = (): ReadonlyMap<string, PaneStateRecord> => snapshot

export function usePaneState(id: string): PaneStateRecord | undefined {
  const subscribe = useCallback((listener: () => void) => subscribePaneState(listener), [])
  const read = useCallback(() => records.get(id), [id])
  return useSyncExternalStore(subscribe, read, NO_STATE)
}

export function usePaneStates(): ReadonlyMap<string, PaneStateRecord> {
  return useSyncExternalStore(subscribePaneState, readStates, () => EMPTY_PANE_STATES)
}
