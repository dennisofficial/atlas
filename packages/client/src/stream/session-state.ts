import {
  ESessionActivity,
  ESessionStatus,
  SANDBOX_WAKE_REASON,
  sessionActivityOf,
} from '@dltech/atlas-core'
import { EStreamErrorCode } from '@dltech/atlas-protocol'

import { wakeElapsedLabelOf } from '../transcript/sandbox-wake-entry'
import { ESessionConnection, type SessionSnapshot } from './session-follower'

type Status = SessionSnapshot['status']

const WORKING: ReadonlySet<ESessionActivity> = new Set([
  ESessionActivity.Setup,
  ESessionActivity.Turn,
  ESessionActivity.Command,
])

const FAILED: ReadonlySet<ESessionStatus> = new Set([
  ESessionStatus.Failed,
  ESessionStatus.SetupFailed,
  ESessionStatus.StartFailed,
])

export const isSessionWorking = (status: Status): boolean =>
  status !== undefined && WORKING.has(sessionActivityOf(status.state))

export const isTurnRunning = (status: Status): boolean =>
  status !== undefined && sessionActivityOf(status.state) === ESessionActivity.Turn

export const isWakingSandbox = (status: Status): boolean =>
  status?.state === ESessionStatus.WaitingForSandbox && status.reason === SANDBOX_WAKE_REASON

export const isSessionFailed = (status: Status): boolean =>
  status !== undefined && FAILED.has(status.state)

export const startFailureOf = (status: Status): { reason: string | undefined } | undefined =>
  status?.state === ESessionStatus.StartFailed ? { reason: status.reason } : undefined

const CONNECTION_LINE: Record<ESessionConnection, string | null> = {
  [ESessionConnection.Live]: null,
  [ESessionConnection.CatchingUp]: 'Catching up…',
  [ESessionConnection.Reconnecting]: 'Reconnecting…',
  [ESessionConnection.Offline]: 'Disconnected',
}

const ERROR_LINE: Record<EStreamErrorCode, string> = {
  [EStreamErrorCode.NotFound]: 'Session not found',
  [EStreamErrorCode.ForbiddenLimit]: 'Too many open sessions',
  [EStreamErrorCode.BadFrame]: 'Stream error — reload',
  [EStreamErrorCode.Internal]: 'Stream error — reload',
}

const errorLineOf = (error: SessionSnapshot['error']): string | null =>
  error === undefined ? null : ERROR_LINE[error]

const WAITING_FOR_SANDBOX_LINE = 'Waiting for the sandbox to start'
const WAKING_SANDBOX_LINE = 'Waking the sandbox'

export const sandboxWaitLabelOf = (args: {
  waking: boolean
  since?: string | undefined
  now?: number | undefined
}): string => {
  const line = args.waking ? WAKING_SANDBOX_LINE : WAITING_FOR_SANDBOX_LINE
  if (args.since === undefined || args.now === undefined) return line
  const elapsed = wakeElapsedLabelOf({ startedAt: args.since, now: args.now })
  return elapsed === '' ? line : `${line} ${elapsed}`
}

const sandboxLineOf = (status: Status): string =>
  sandboxWaitLabelOf({ waking: status?.reason === SANDBOX_WAKE_REASON })

export const workHintOf = (args: {
  status: Status
  now?: number | undefined
}): string | undefined =>
  args.status?.state === ESessionStatus.WaitingForSandbox
    ? sandboxWaitLabelOf({
        waking: args.status.reason === SANDBOX_WAKE_REASON,
        since: args.status.since,
        now: args.now,
      })
    : undefined

const statusLineOf = (status: Status): string | null => {
  if (status?.state === ESessionStatus.SetupFailed) {
    return status.reason === undefined ? 'Setup failed' : `Setup failed: ${status.reason}`
  }
  if (status?.state === ESessionStatus.WaitingForCredentials) return 'Waiting for model credentials'
  if (status?.state === ESessionStatus.WaitingForSandbox) {
    return sandboxLineOf(status)
  }
  return null
}

export const canReconnectOf = (snapshot: Pick<SessionSnapshot, 'connection'>): boolean =>
  snapshot.connection === ESessionConnection.Reconnecting ||
  snapshot.connection === ESessionConnection.Offline

export const sessionStateLineOf = (
  snapshot: Pick<SessionSnapshot, 'status' | 'connection' | 'error'>,
): string | null =>
  statusLineOf(snapshot.status) ??
  errorLineOf(snapshot.error) ??
  CONNECTION_LINE[snapshot.connection]
