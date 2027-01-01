import type { BacklogOutcome, BacklogStartOutput } from '@dltech/atlas-protocol'
import { useRef, useState } from 'react'

import { alertBacklogFailure, alertBacklogRefusal } from '../backlog-alerts'
import type { BacklogApi } from '../backlog-api'

export enum EBacklogItemAction {
  Talk = 'talk',
  Start = 'start',
  Release = 'release',
  Drop = 'drop',
  Reopen = 'reopen',
}

type TOutcome = BacklogOutcome | BacklogStartOutput

export const useBacklogItemActions = ({
  client,
  reload,
}: {
  client: BacklogApi | null
  reload: () => void
}) => {
  const inFlight = useRef(false)
  const [running, setRunning] = useState<EBacklogItemAction | null>(null)

  const run = async ({
    action,
    title,
    send,
  }: {
    action: EBacklogItemAction
    title: string
    send: (client: BacklogApi) => Promise<TOutcome>
  }): Promise<TOutcome | undefined> => {
    if (client === null || inFlight.current) return undefined
    inFlight.current = true
    setRunning(action)
    try {
      const outcome = await send(client)
      if (!outcome.ok) alertBacklogRefusal({ title, message: outcome.message })
      return outcome
    } catch (error) {
      alertBacklogFailure({ title, error })
      return undefined
    } finally {
      inFlight.current = false
      setRunning(null)
      reload()
    }
  }

  return { running, run }
}
