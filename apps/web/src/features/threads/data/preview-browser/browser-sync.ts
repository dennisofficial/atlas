import type { BrowserWorkspaceState } from '@dltech/atlas-protocol'
import {
  BROWSER_SYNC_DELAY_MS,
  EBrowserSyncStatus,
  createBrowserSync as createWorkspaceBrowserSync,
  type BrowserDirtyMarker,
  type BrowserSync,
  type BrowserSyncStatus,
  type BrowserSyncTimers,
  type BrowserTimer,
} from '@dltech/atlas-client/browser'

import type { SessionBrowserApi } from '@/features/sessions/data/session-browser-api'

import type { BrowserState } from './browser-model'
import { fromWorkspaceState, toWorkspaceState } from './browser-persistence'

export { BROWSER_SYNC_DELAY_MS, EBrowserSyncStatus }
export type { BrowserDirtyMarker, BrowserSync, BrowserSyncStatus, BrowserSyncTimers, BrowserTimer }

export function createBrowserSync(args: {
  sessionId: string
  api: SessionBrowserApi
  read: () => BrowserState
  apply: (state: BrowserState) => void
  dirty: BrowserDirtyMarker
  delayMs?: number
  timers?: BrowserSyncTimers
}): BrowserSync {
  const read = (): BrowserWorkspaceState => toWorkspaceState(args.read())
  return createWorkspaceBrowserSync({
    sessionId: args.sessionId,
    api: args.api,
    read,
    apply: (state) => args.apply(fromWorkspaceState(state)),
    dirty: args.dirty,
    delayMs: args.delayMs,
    timers: args.timers,
  })
}
