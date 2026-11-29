import { createSessionsFeed } from '@dltech/atlas-client/stream'
import type { StreamSessionRow } from '@dltech/atlas-protocol'
import { useEffect, useMemo, useState } from 'react'
import { AppState } from 'react-native'

import { useAuth } from '../../auth/auth-provider'
import { sessionStream } from './session-stream'
import { warmSessionRowsOf } from './warm-session-rows'

export const useSessionRows = (): readonly StreamSessionRow[] | undefined => {
  const { api, user } = useAuth()
  const warm = useMemo(() => warmSessionRowsOf(user?.id), [user?.id])
  const [rows, setRows] = useState<readonly StreamSessionRow[] | undefined>(() => warm?.read())

  useEffect(() => {
    if (api === undefined) return undefined
    const retained = createSessionsFeed({
      follow: () => sessionStream(api).followSessions(),
      write: (fresh) => {
        setRows(fresh)
        warm?.write(fresh)
      },
    }).retain()
    return () => {
      retained()
      warm?.flush()
    }
  }, [api, warm])

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      if (state !== 'active') warm?.flush()
    })
    return () => subscription.remove()
  }, [warm])

  return rows
}
