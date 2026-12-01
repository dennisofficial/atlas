import { useCallback, useEffect, useState } from 'react'

import { useAuth } from '../../auth/auth-provider'
import { actionFailureTextOf } from './action-failure'
import { livingRemovalsOf, withRemoval, withoutRemoval } from './subscriptions-model'

export type SubscriptionRemoval = {
  removing: ReadonlySet<string>
  failure: string | undefined
  remove: (subscriptionId: string) => void
}

export const useSubscriptionRemoval = (args: {
  sessionId: string
  rows: readonly { id: string }[]
}): SubscriptionRemoval => {
  const { api } = useAuth()
  const { sessionId, rows } = args
  const [removing, setRemoving] = useState<ReadonlySet<string>>(new Set())
  const [failure, setFailure] = useState<string | undefined>(undefined)

  useEffect(() => {
    setRemoving((held) => livingRemovalsOf({ rows, removing: held }))
  }, [rows])

  const remove = useCallback(
    (subscriptionId: string) => {
      if (api === undefined) return
      setFailure(undefined)
      setRemoving((held) => withRemoval({ removing: held, id: subscriptionId }))
      api.sessions.unsubscribe.mutate({ sessionId, subscriptionId }).catch((error: unknown) => {
        setRemoving((held) => withoutRemoval({ removing: held, id: subscriptionId }))
        setFailure(actionFailureTextOf(error))
      })
    },
    [api, sessionId],
  )

  return { removing, failure, remove }
}
