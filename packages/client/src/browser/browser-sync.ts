import {
  BROWSER_NEW_TAB_URL,
  type BrowserWorkspaceState,
  type SessionBrowser,
} from '@dltech/atlas-protocol'

export enum EBrowserSyncStatus {
  Idle = 'idle',
  Loading = 'loading',
  Saving = 'saving',
  Error = 'error',
}

export type BrowserSyncStatus = EBrowserSyncStatus

export type BrowserTimer = { cancel: () => void }

export type BrowserSyncTimers = {
  after: (args: { ms: number; run: () => void }) => BrowserTimer
}

export type BrowserDirtyMarker = {
  read: () => boolean
  write: (dirty: boolean) => void
}

export type SessionBrowserApi = {
  get: (sessionId: string) => Promise<SessionBrowser | null>
  put: (args: { sessionId: string; state: BrowserWorkspaceState }) => Promise<SessionBrowser>
}

export type BrowserSync = {
  start: () => void
  change: (state: BrowserWorkspaceState) => void
  observe: (state: BrowserWorkspaceState) => void
  flush: () => Promise<void>
  retry: () => void
  status: () => BrowserSyncStatus
  subscribe: (listener: () => void) => () => void
  dispose: () => void
}

export const BROWSER_SYNC_DELAY_MS = 400

const DOM_TIMERS: BrowserSyncTimers = {
  after: ({ ms, run }) => {
    const handle = setTimeout(run, ms)
    return { cancel: () => clearTimeout(handle) }
  },
}

const hasOpenPage = (state: BrowserWorkspaceState): boolean =>
  state.tabs.some((tab) => (tab.history[tab.index] ?? BROWSER_NEW_TAB_URL) !== BROWSER_NEW_TAB_URL)

export function createBrowserSync(args: {
  sessionId: string
  api: SessionBrowserApi
  read: () => BrowserWorkspaceState
  apply: (state: BrowserWorkspaceState) => void
  dirty: BrowserDirtyMarker
  delayMs?: number
  timers?: BrowserSyncTimers
}): BrowserSync {
  const { sessionId, api, read, apply, dirty } = args
  const delayMs = args.delayMs ?? BROWSER_SYNC_DELAY_MS
  const timers = args.timers ?? DOM_TIMERS
  const listeners = new Set<() => void>()
  let status: BrowserSyncStatus = EBrowserSyncStatus.Idle
  let started = false
  let hydrated = false
  let editedWhileLoading = false
  let pending: BrowserWorkspaceState | null = null
  let inflight: Promise<void> | null = null
  let timer: BrowserTimer | null = null
  let draining = false
  let flushing: Promise<void> | null = null
  let disposed = false

  const setStatus = (next: BrowserSyncStatus) => {
    if (status === next) return
    status = next
    for (const listener of listeners) listener()
  }

  const cancelTimer = () => {
    timer?.cancel()
    timer = null
  }

  const send = (): Promise<void> => {
    if (inflight !== null) return inflight
    if (pending === null || !hydrated) return Promise.resolve()
    const state = pending
    pending = null
    setStatus(EBrowserSyncStatus.Saving)
    inflight = api
      .put({ sessionId, state })
      .then(() => {
        inflight = null
        if (pending !== null) {
          if (!draining) schedule()
          return
        }
        dirty.write(false)
        setStatus(EBrowserSyncStatus.Idle)
      })
      .catch(() => {
        inflight = null
        if (pending === null) pending = state
        setStatus(EBrowserSyncStatus.Error)
      })
    return inflight
  }

  const schedule = () => {
    cancelTimer()
    timer = timers.after({
      ms: delayMs,
      run: () => {
        timer = null
        void send()
      },
    })
  }

  const drain = async (): Promise<void> => {
    draining = true
    try {
      while (
        !disposed &&
        hydrated &&
        status !== EBrowserSyncStatus.Error &&
        (inflight !== null || pending !== null)
      ) {
        if (inflight !== null) await inflight
        else await send()
      }
    } finally {
      draining = false
    }
  }

  const hydrate = () => {
    setStatus(EBrowserSyncStatus.Loading)
    api.get(sessionId).then(
      (remote) => {
        if (disposed) return
        hydrated = true
        if (editedWhileLoading) {
          schedule()
          return
        }
        if (dirty.read()) {
          pending = read()
          schedule()
          return
        }
        if (remote !== null) {
          apply(remote.state)
          setStatus(EBrowserSyncStatus.Idle)
          return
        }
        const local = read()
        if (!hasOpenPage(local)) {
          setStatus(EBrowserSyncStatus.Idle)
          return
        }
        pending = local
        schedule()
      },
      () => {
        if (disposed) return
        setStatus(EBrowserSyncStatus.Error)
      },
    )
  }

  const start = () => {
    if (started || disposed) return
    started = true
    hydrate()
  }

  const queue = (state: BrowserWorkspaceState) => {
    pending = state
    dirty.write(true)
    if (!hydrated || draining) return
    schedule()
  }

  const change: BrowserSync['change'] = (state) => {
    if (disposed) return
    if (!hydrated) {
      pending = state
      dirty.write(true)
      editedWhileLoading = true
      return
    }
    queue(state)
  }

  const observe: BrowserSync['observe'] = (state) => {
    if (disposed) return
    if (!hydrated) {
      if (editedWhileLoading) pending = state
      return
    }
    queue(state)
  }

  const flush = (): Promise<void> => {
    cancelTimer()
    if (disposed) return Promise.resolve()
    flushing ??= drain().finally(() => {
      flushing = null
    })
    return flushing
  }

  const retry = () => {
    if (disposed) return
    if (!hydrated) {
      if (status !== EBrowserSyncStatus.Loading) hydrate()
      return
    }
    if (pending !== null) {
      void send()
      return
    }
    if (status === EBrowserSyncStatus.Error) hydrate()
  }

  const subscribe: BrowserSync['subscribe'] = (listener) => {
    listeners.add(listener)
    return () => void listeners.delete(listener)
  }

  const dispose = () => {
    disposed = true
    cancelTimer()
    listeners.clear()
  }

  return { start, change, observe, flush, retry, status: () => status, subscribe, dispose }
}
