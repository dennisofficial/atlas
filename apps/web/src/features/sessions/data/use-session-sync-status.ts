import { useEffect, useState } from 'react'

import {
  CATCH_UP_STATUS_DELAY_MS,
  ESessionConnection,
  sessionSyncStatusOf,
  type SessionSnapshot,
} from '@dltech/atlas-client/stream'

export function useSessionSyncStatus(
  snapshot: Pick<SessionSnapshot, 'status' | 'connection' | 'error'>,
) {
  const [catchUpReady, setCatchUpReady] = useState(false)
  useEffect(() => {
    setCatchUpReady(false)
    if (snapshot.connection !== ESessionConnection.CatchingUp) return
    const timer = setTimeout(() => setCatchUpReady(true), CATCH_UP_STATUS_DELAY_MS)
    return () => clearTimeout(timer)
  }, [snapshot.connection])
  return sessionSyncStatusOf({ snapshot, catchUpReady })
}
