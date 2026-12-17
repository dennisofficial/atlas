import type { CallId, PendingInputsState, PromptMark, RecordEvent } from '@dltech/atlas-core'
import type {
  EStreamErrorCode,
  SessionStatusOutput,
  SessionViewOutput,
} from '@dltech/atlas-protocol'

import type { QuickStopEvidence } from '../session/quick-stop-restore'
import { EStreamConnectionState } from './connection-machine'
import type { DerivedView, FrameFacts } from './derived-session-view'
import type { OpenOverlay, OverlayState } from './overlay-store'
import type { SessionCursor, SessionWindow } from './session-window'
import type { ShellTail } from './shell-tails'

export enum ESessionConnection {
  Live = 'live',
  CatchingUp = 'catching-up',
  Reconnecting = 'reconnecting',
  Offline = 'offline',
}

export type SessionSnapshot = {
  events: readonly RecordEvent[]
  foldable: readonly RecordEvent[]
  quickStops: readonly QuickStopEvidence[]
  pending: PendingInputsState
  cursor: SessionCursor | undefined
  status: SessionStatusOutput | undefined
  view?: SessionViewOutput | undefined
  prompts: readonly PromptMark[]
  overlay: OpenOverlay | undefined
  setupOutput?: string | undefined
  shells: Readonly<Record<string, ShellTail>>
  toolOutputs: ReadonlyMap<CallId, string>
  connection: ESessionConnection
  error: EStreamErrorCode | undefined
  skipped: number
  writerAhead: boolean
  fromCache: boolean
}

export type FollowedState = {
  window: SessionWindow
  overlay: OverlayState
  frame: FrameFacts
  prompts: readonly PromptMark[]
  setupOutput: string
  shells: Readonly<Record<string, ShellTail>>
  toolOutputs: ReadonlyMap<CallId, string>
  phase: EStreamConnectionState
  live: boolean
  error: EStreamErrorCode | undefined
  skipped: number
  writerAhead: boolean
  fromCache: boolean
}

export const connectionOf = (inner: Pick<FollowedState, 'phase' | 'live'>): ESessionConnection => {
  if (inner.phase === EStreamConnectionState.Closed) return ESessionConnection.Offline
  if (inner.phase !== EStreamConnectionState.Open) return ESessionConnection.Reconnecting
  return inner.live ? ESessionConnection.Live : ESessionConnection.CatchingUp
}

export const snapshotOf = (args: {
  inner: FollowedState
  derived: DerivedView
}): SessionSnapshot => ({
  events: args.inner.window.events,
  foldable: args.inner.window.foldable,
  quickStops: args.inner.window.quickStops.evidence,
  pending: args.inner.window.pending,
  cursor: args.inner.window.cursor,
  status: args.derived.status,
  view: args.derived.view,
  prompts: args.inner.prompts,
  overlay: args.inner.overlay.open,
  setupOutput: args.inner.setupOutput,
  shells: args.inner.shells,
  toolOutputs: args.inner.toolOutputs,
  connection: connectionOf(args.inner),
  error: args.inner.error,
  skipped: args.inner.skipped,
  writerAhead: args.inner.writerAhead,
  fromCache: args.inner.fromCache,
})
