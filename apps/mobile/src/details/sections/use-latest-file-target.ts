import type { SessionFileLinkTarget } from '@dltech/atlas-core'
import { useEffect, useState } from 'react'

import { useAuth } from '../../auth/auth-provider'
import { latestFileTargetOf } from '../../thread/files/snapshot-link'

export const useLatestFileTarget = (args: {
  source: string | undefined
  sessionId: string
}): SessionFileLinkTarget | undefined => {
  const { api } = useAuth()
  const { source, sessionId } = args
  const [target, setTarget] = useState<SessionFileLinkTarget>()

  useEffect(() => {
    const context = latestFileTargetOf({ source, sessionId, checkouts: [] })
    setTarget(context)
    if (source === undefined || api === undefined || context) return
    let current = true
    api.sessions.changes
      .query({ sessionId })
      .then((output) => {
        if (!current) return
        const checkouts = output.checkouts.map((checkout) => ({
          id: checkout.checkoutId,
          path: checkout.worktreePath,
          updatedAt: checkout.updatedAt,
        }))
        setTarget(latestFileTargetOf({ source, sessionId, checkouts }))
      })
      .catch(() => {
        if (current) setTarget(undefined)
      })
    return () => {
      current = false
    }
  }, [api, source, sessionId])

  return target
}
