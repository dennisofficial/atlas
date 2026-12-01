import { restartService, stopService } from '@dltech/atlas-session-details'
import { useCallback, useState } from 'react'

import { useAuth } from '../../auth/auth-provider'
import { actionFailureTextOf } from './action-failure'

export type ServiceActions = {
  failure: string | undefined
  stop: (serviceId: string) => Promise<boolean>
  restart: (serviceId: string) => Promise<boolean>
}

export const useServiceActions = (sessionId: string): ServiceActions => {
  const { api } = useAuth()
  const [failure, setFailure] = useState<string | undefined>(undefined)

  const run = useCallback(
    async (action: typeof stopService, serviceId: string): Promise<boolean> => {
      if (api === undefined) return false
      setFailure(undefined)
      try {
        await action({
          api: { command: (input) => api.sessions.command.mutate(input) },
          sessionId,
          serviceId,
        })
        return true
      } catch (error) {
        setFailure(actionFailureTextOf(error))
        return false
      }
    },
    [api, sessionId],
  )

  const stop = useCallback((serviceId: string) => run(stopService, serviceId), [run])
  const restart = useCallback((serviceId: string) => run(restartService, serviceId), [run])
  return { failure, stop, restart }
}
