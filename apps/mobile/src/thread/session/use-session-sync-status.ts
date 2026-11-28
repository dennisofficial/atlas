import { useEffect, useState } from 'react'

import {
  CATCH_UP_STATUS_DELAY_MS,
  ESessionConnection,
  sessionSyncStatusOf,
  type SessionSnapshot,
} from '@dltech/atlas-client/stream'

export function useSessionSyncStatus(args: {
  sessionId: string
  snapshot: Pick<SessionSnapshot, 'status' | 'connection' | 'error'>
}) {
  const [catchUpReady, setCatchUpReady] = useState(false)
  useEffect(() => {
    setCatchUpReady(false)
    if (args.snapshot.connection !== ESessionConnection.CatchingUp) return
    const timer = setTimeout(() => setCatchUpReady(true), CATCH_UP_STATUS_DELAY_MS)
    return () => clearTimeout(timer)
  }, [args.sessionId, args.snapshot.connection])
  return sessionSyncStatusOf({ snapshot: args.snapshot, catchUpReady })
}
