import type { ApiClient } from '@dltech/atlas-api-router'
import { createRoutineRunWatch } from '@dltech/atlas-client/routines'
import { createSessionsFeed } from '@dltech/atlas-client/stream'
import type { Routine, SessionSummary } from '@dltech/atlas-protocol'
import { useEffect, useState } from 'react'

import { sessionStream } from '../thread/session/session-stream'
import { notifyRoutinesChanged } from './routine-changes'

export const useRoutineRunWatch = ({
  api,
  routines,
}: {
  api: ApiClient | undefined
  routines: readonly Routine[] | null
}): readonly SessionSummary[] | undefined => {
  const [live, setLive] = useState<readonly SessionSummary[] | undefined>(undefined)
  const [watch] = useState(createRoutineRunWatch)

  useEffect(() => {
    if (api === undefined) return undefined
    return createSessionsFeed({
      follow: () => sessionStream(api).followSessions(),
      write: setLive,
    }).retain()
  }, [api])

  useEffect(() => {
    if (live === undefined || routines === null) return
    if (watch.observe({ sessions: live, routines }).length === 0) return
    notifyRoutinesChanged()
  }, [live, routines, watch])

  return live
}
