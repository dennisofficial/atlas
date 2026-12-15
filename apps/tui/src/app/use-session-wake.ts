import { useCallback, useEffect, useRef, useState } from 'react'

import type { SessionApi } from './session-api'

export enum EPodWake {
  Asleep = 'asleep',
  Waking = 'waking',
  Failed = 'failed',
  Elsewhere = 'elsewhere',
}

export type PodWake = { state: EPodWake; handleWake: () => void }

export function useSessionWake(args: {
  api: Pick<SessionApi, 'wakePod'>
  sessionId: string
  live: boolean
  archived?: boolean
}): PodWake {
  const { api, sessionId, live } = args
  const archived = args.archived === true
  const [local, setLocal] = useState<EPodWake | null>(null)
  const inFlight = useRef(false)

  useEffect(() => {
    setLocal(null)
  }, [sessionId])

  useEffect(() => {
    if (live) setLocal(null)
  }, [live])

  const handleWake = useCallback(() => {
    if (archived) return
    if (inFlight.current) return
    inFlight.current = true
    setLocal(EPodWake.Waking)
    void api.wakePod({ sessionId }).then(
      (reply) => {
        inFlight.current = false
        if (reply.state === 'elsewhere') setLocal(EPodWake.Elsewhere)
      },
      () => {
        inFlight.current = false
        setLocal(EPodWake.Failed)
      },
    )
  }, [api, archived, sessionId])

  return { state: live || archived ? EPodWake.Asleep : (local ?? EPodWake.Asleep), handleWake }
}
