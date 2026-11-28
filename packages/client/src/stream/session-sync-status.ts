import { ESessionConnection, type SessionSnapshot } from './session-follower'
import { sessionStateLineOf } from './session-state'

export const CATCH_UP_STATUS_DELAY_MS = 400

export const sessionSyncStatusOf = (args: {
  snapshot: Pick<SessionSnapshot, 'status' | 'connection' | 'error'>
  catchUpReady: boolean
}): { line: string | null; catchingUp: boolean } => {
  const line = sessionStateLineOf(args.snapshot)
  const catchingUp =
    args.snapshot.connection === ESessionConnection.CatchingUp && line === 'Catching up…'
  if (catchingUp && !args.catchUpReady) return { line: null, catchingUp: false }
  return { line, catchingUp }
}
