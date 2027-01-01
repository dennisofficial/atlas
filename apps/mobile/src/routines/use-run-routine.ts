import { oneRunAtATime } from '@dltech/atlas-client/routines'
import type { Routine } from '@dltech/atlas-protocol'
import { useState } from 'react'

import { alertBacklogFailure } from '../backlog/backlog-alerts'
import { handleOpenSession } from '../routine-parts/open-session'
import type { RoutinesApi } from './routines-api'

export const useRunRoutine = (client: Pick<RoutinesApi, 'runNow'> | null) => {
  const [guard] = useState(oneRunAtATime)

  return ({ routineId, name }: Pick<Routine, 'routineId' | 'name'>) =>
    guard({
      key: routineId,
      request: async () => {
        if (client === null) return
        try {
          const { sessionId } = await client.runNow({ routineId })
          handleOpenSession(sessionId)
        } catch (error) {
          alertBacklogFailure({ title: `Could not run ${name}`, error })
        }
      },
    })
}
