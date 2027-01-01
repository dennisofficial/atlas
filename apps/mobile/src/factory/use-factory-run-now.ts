import { oneRunAtATime } from '@dltech/atlas-client/routines'
import { useState } from 'react'

import { alertBacklogFailure } from '../backlog/backlog-alerts'
import { handleOpenSession } from '../routine-parts/open-session'
import { notifyRoutinesChanged } from '../routines/routine-changes'
import type { RoutinesApi } from '../routines/routines-api'

export const useFactoryRunNow = (client: { routines: Pick<RoutinesApi, 'runNow'> } | null) => {
  const [starting, setStarting] = useState(false)
  const [guard] = useState(oneRunAtATime)

  const runNow = async ({ routineId, name }: { routineId: string; name: string }) => {
    if (client === null) return
    await guard({
      key: routineId,
      request: async () => {
        setStarting(true)
        try {
          const { sessionId } = await client.routines.runNow({ routineId })
          notifyRoutinesChanged()
          handleOpenSession(sessionId)
        } catch (error) {
          alertBacklogFailure({ title: `Could not run ${name}`, error })
        } finally {
          setStarting(false)
        }
      },
    })
  }

  return { starting, runNow }
}
