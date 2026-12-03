import { useCallback, useRef, useState } from 'react'

import { messageOf } from './app-next-support'
import type { SessionApi } from './session-api'

export type SessionArchiveControl = {
  archived: boolean
  busy: boolean
  handleUnarchive: () => void
}

export function useSessionArchive(args: {
  api: SessionApi
  sessionId: string
  archived: boolean
  onProblem: (reason: string) => void
}): SessionArchiveControl {
  const [busy, setBusy] = useState(false)
  const inFlight = useRef(false)
  const problem = useRef(args.onProblem)
  problem.current = args.onProblem
  const { api, sessionId } = args

  const handleUnarchive = useCallback(() => {
    if (inFlight.current) return
    inFlight.current = true
    setBusy(true)
    void api
      .archive({ sessionId, archived: false })
      .catch((failure: unknown) => {
        problem.current(`could not unarchive the session — ${messageOf(failure)}`)
      })
      .finally(() => {
        inFlight.current = false
        setBusy(false)
      })
  }, [api, sessionId])

  return { archived: args.archived, busy, handleUnarchive }
}
