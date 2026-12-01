import type { ContextMirrorFile } from '@dltech/atlas-protocol'
import { useCallback, useEffect, useState } from 'react'

import { useAuth } from '../../auth/auth-provider'

export type ContextFileState = {
  file: ContextMirrorFile | undefined
  failed: boolean
  refresh: () => void
}

export const useContextFile = (args: {
  sessionId: string
  path: string
  refreshKey: string
}): ContextFileState => {
  const { api } = useAuth()
  const { sessionId, path, refreshKey } = args
  const [file, setFile] = useState<ContextMirrorFile | undefined>(undefined)
  const [failed, setFailed] = useState(false)
  const [reads, setReads] = useState(0)

  useEffect(() => {
    if (api === undefined) {
      setFailed(true)
      return
    }
    let current = true
    api.contextMirror.read
      .query({ sessionId, path })
      .then((output) => {
        if (!current) return
        setFile(output.file)
        setFailed(false)
      })
      .catch(() => {
        if (current) setFailed(true)
      })
    return () => {
      current = false
    }
  }, [api, sessionId, path, refreshKey, reads])

  const refresh = useCallback(() => {
    setFile(undefined)
    setFailed(false)
    setReads((held) => held + 1)
  }, [])

  return { file, failed, refresh }
}
