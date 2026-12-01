import type { ContextMirrorEntry } from '@dltech/atlas-protocol'
import { useEffect, useState } from 'react'

import { useAuth } from '../../auth/auth-provider'

export type ContextMirrorState = {
  files: readonly ContextMirrorEntry[] | undefined
  failed: boolean
}

export const useContextMirror = (args: {
  sessionId: string
  refreshKey: string
}): ContextMirrorState => {
  const { api } = useAuth()
  const { sessionId, refreshKey } = args
  const [state, setState] = useState<ContextMirrorState>({ files: undefined, failed: false })

  useEffect(() => {
    if (api === undefined) return
    let current = true
    api.contextMirror.list
      .query({ sessionId })
      .then((output) => {
        if (current) setState({ files: output.files, failed: false })
      })
      .catch(() => {
        if (current) setState((held) => ({ files: held.files, failed: true }))
      })
    return () => {
      current = false
    }
  }, [api, sessionId, refreshKey])

  return state
}
