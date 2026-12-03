import { useCallback, useState } from 'react'

import { useAuth } from '../../auth/auth-provider'

export const UNARCHIVE_FAILURE = 'Could not unarchive this session.'

export type UnarchiveSession = {
  handleUnarchive: () => void
  pending: boolean
  failure: string | null
}

export const useUnarchiveSession = ({ sessionId }: { sessionId: string }): UnarchiveSession => {
  const { api } = useAuth()
  const [pending, setPending] = useState(false)
  const [failure, setFailure] = useState<string | null>(null)

  const handleUnarchive = useCallback(() => {
    if (api === undefined || pending) return
    setFailure(null)
    setPending(true)
    void api.sessions.archive
      .mutate({ sessionId, archived: false })
      .catch(() => setFailure(UNARCHIVE_FAILURE))
      .finally(() => setPending(false))
  }, [api, pending, sessionId])

  return { handleUnarchive, pending, failure }
}
