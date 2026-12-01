import type { BellCommand } from '@dltech/atlas-session-details'
import { useCallback, useMemo, useState } from 'react'

import { useAuth } from '../../auth/auth-provider'
import { BELL_FAILED_TEXT, runBellCommand, type BellApi } from './pull-requests-bell'

export type PullRequestBellControl = {
  busyKeys: ReadonlySet<string>
  error: string | undefined
  toggle: (args: { key: string; command: BellCommand }) => void
}

export const usePullRequestBell = (sessionId: string): PullRequestBellControl => {
  const { api } = useAuth()
  const [busyKeys, setBusyKeys] = useState<ReadonlySet<string>>(() => new Set())
  const [error, setError] = useState<string | undefined>(undefined)
  const bellApi = useMemo<BellApi | undefined>(
    () =>
      api === undefined
        ? undefined
        : {
            subscribe: (input) => api.sessions.subscribe.mutate(input),
            unsubscribe: (input) => api.sessions.unsubscribe.mutate(input),
          },
    [api],
  )

  const toggle = useCallback(
    ({ key, command }: { key: string; command: BellCommand }) => {
      if (bellApi === undefined) return
      setError(undefined)
      setBusyKeys((held) => new Set(held).add(key))
      runBellCommand({ api: bellApi, sessionId, command })
        .catch(() => setError(BELL_FAILED_TEXT))
        .finally(() =>
          setBusyKeys((held) => {
            const next = new Set(held)
            next.delete(key)
            return next
          }),
        )
    },
    [bellApi, sessionId],
  )

  return { busyKeys, error, toggle }
}
