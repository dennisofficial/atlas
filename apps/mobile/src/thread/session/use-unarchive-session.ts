import { useCallback, useState } from 'react'

import { useAuth } from '../../auth/auth-provider'

export const UNARCHIVE_FAILURE = 'Could not restore this session.'

export type UnarchiveSession = {
  handleUnarchive: () => void
  pending: boolean
  failure: string | null
  restored: boolean
}

export const useUnarchiveSession = ({
  sessionId,
  onRestored,
}: {
  sessionId: string
  onRestored?: (() => void) | undefined
}): UnarchiveSession => {
  const { api } = useAuth()
  const [pending, setPending] = useState(false)
  const [failure, setFailure] = useState<string | null>(null)
  const [restored, setRestored] = useState(false)

  const handleUnarchive = useCallback(() => {
    if (api === undefined || pending) return
    setFailure(null)
    setPending(true)
    void api.sessions.archive
      .mutate({ sessionId, archived: false })
      .then(() => {
        setRestored(true)
        onRestored?.()
      })
      .catch(() => setFailure(UNARCHIVE_FAILURE))
      .finally(() => setPending(false))
  }, [api, onRestored, pending, sessionId])

  return { handleUnarchive, pending, failure, restored }
}
