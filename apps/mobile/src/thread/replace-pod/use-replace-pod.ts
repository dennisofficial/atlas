import type { ApiClient } from '@dltech/atlas-api-router'
import { type PodResizeApi, replacePod } from '@dltech/atlas-session-details'
import { useState } from 'react'

import { useAuth } from '../../auth/auth-provider'
import { confirmReplacePod } from './replace-pod-confirm'
import { runReplacePod } from './replace-pod-flow'

export const REPLACE_POD_SIGN_IN_REQUIRED = 'Sign in again to replace the pod.'

const commandApiOf = (api: ApiClient | undefined): PodResizeApi => ({
  command: (input) => {
    if (api === undefined) return Promise.reject(new Error(REPLACE_POD_SIGN_IN_REQUIRED))
    return api.sessions.command.mutate(input)
  },
})

export const useReplacePod = (sessionId: string | undefined) => {
  const { api } = useAuth()
  const [error, setError] = useState<string | undefined>(undefined)
  const handleReplace = () => {
    if (sessionId === undefined) return
    runReplacePod({
      confirm: confirmReplacePod,
      send: () => replacePod({ api: commandApiOf(api), sessionId }),
      onStart: () => setError(undefined),
      onError: setError,
    })
  }
  return { error, handleReplace }
}
