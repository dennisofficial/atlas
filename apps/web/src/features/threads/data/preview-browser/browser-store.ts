import {
  dirtyKeyOf,
  parseBrowserState,
  serializeBrowserState,
  storageKeyOf,
} from './browser-persistence'
import type { BrowserState } from './browser-model'

const DIRTY_VALUE = '1'

export type BrowserChange = (context: { state: BrowserState }) => BrowserState

export type BrowserStore = {
  read: (threadId: string) => BrowserState
  readAll: () => Record<string, BrowserState>
  update: (args: { threadId: string; change: BrowserChange }) => BrowserState
  set: (args: { threadId: string; state: BrowserState }) => void
  isDirty: (threadId: string) => boolean
  setDirty: (args: { threadId: string; dirty: boolean }) => void
  subscribe: (listener: () => void) => () => void
}

type StoreDeps = {
  storage: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> | undefined
}

export function createBrowserStore(deps: StoreDeps): BrowserStore {
  const { storage } = deps
  const states = new Map<string, BrowserState>()
  const listeners = new Set<() => void>()
  let snapshot: Record<string, BrowserState> = {}

  const load = (threadId: string): BrowserState => {
    let raw: string | null = null
    try {
      raw = storage?.getItem(storageKeyOf(threadId)) ?? null
    } catch {}
    return parseBrowserState(raw)
  }

  const read = (threadId: string): BrowserState => {
    const held = states.get(threadId)
    if (held !== undefined) return held
    const loaded = load(threadId)
    states.set(threadId, loaded)
    snapshot = { ...snapshot, [threadId]: loaded }
    return loaded
  }

  const persist = (args: { threadId: string; state: BrowserState }) => {
    try {
      storage?.setItem(storageKeyOf(args.threadId), serializeBrowserState(args.state))
    } catch {}
  }

  const hold = (args: { threadId: string; state: BrowserState }) => {
    states.set(args.threadId, args.state)
    snapshot = { ...snapshot, [args.threadId]: args.state }
    persist(args)
    for (const listener of listeners) listener()
  }

  const update: BrowserStore['update'] = ({ threadId, change }) => {
    const current = read(threadId)
    const next = change({ state: current })
    if (next === current) return current
    hold({ threadId, state: next })
    return next
  }

  const set: BrowserStore['set'] = ({ threadId, state }) => {
    if (read(threadId) === state) return
    hold({ threadId, state })
  }

  const isDirty: BrowserStore['isDirty'] = (threadId) => {
    try {
      return storage?.getItem(dirtyKeyOf(threadId)) === DIRTY_VALUE
    } catch {
      return false
    }
  }

  const setDirty: BrowserStore['setDirty'] = ({ threadId, dirty }) => {
    try {
      if (dirty) storage?.setItem(dirtyKeyOf(threadId), DIRTY_VALUE)
      else storage?.removeItem(dirtyKeyOf(threadId))
    } catch {}
  }

  const subscribe: BrowserStore['subscribe'] = (listener) => {
    listeners.add(listener)
    return () => void listeners.delete(listener)
  }

  return { read, readAll: () => snapshot, update, set, isDirty, setDirty, subscribe }
}
