import { useState } from 'react'

import { alertBacklogFailure } from '../backlog/backlog-alerts'
import { handleOpenSession } from '../routine-parts/open-session'
import { notifyRoutinesChanged } from '../routines/routine-changes'
import type { FactoryApi } from './factory-api'

export const useFactoryRunNow = (client: FactoryApi | null) => {
  const [starting, setStarting] = useState(false)

  const runNow = async ({ routineId, name }: { routineId: string; name: string }) => {
    if (client === null) return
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
  }

  return { starting, runNow }
}
