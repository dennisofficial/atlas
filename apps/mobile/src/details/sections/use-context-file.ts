import type { ContextMirrorFile, FileContent } from '@dltech/atlas-protocol'
import { useCallback, useEffect, useState } from 'react'

import { useAuth } from '../../auth/auth-provider'

export type ContextFileState = {
  file: ContextMirrorFile | undefined
  failed: boolean
  reason: string | undefined
  refresh: () => void
}

type TFileRead = { file: ContextMirrorFile | undefined; reason: string | undefined }

const workspaceFileOf = (file: FileContent): TFileRead =>
  file.type === 'refused' ? { file: undefined, reason: file.reason } : { file, reason: undefined }

export const useContextFile = (args: {
  sessionId: string
  path: string
  checkoutId?: string | undefined
  refreshKey: string
}): ContextFileState => {
  const { api } = useAuth()
  const { sessionId, path, checkoutId, refreshKey } = args
  const [file, setFile] = useState<ContextMirrorFile | undefined>(undefined)
  const [failed, setFailed] = useState(false)
  const [reason, setReason] = useState<string | undefined>(undefined)
  const [reads, setReads] = useState(0)

  useEffect(() => {
    setFile(undefined)
    setFailed(false)
    setReason(undefined)
    if (api === undefined) {
      setFailed(true)
      return
    }
    let current = true
    const read: Promise<TFileRead> =
      checkoutId === undefined
        ? api.contextMirror.read
            .query({ sessionId, path })
            .then((output) => ({ file: output.file, reason: undefined }))
        : api.files.read
            .query({ sessionId, path, checkoutId })
            .then((output) => workspaceFileOf(output.file))
    read
      .then((state) => {
        if (!current) return
        setFile(state.file)
        setReason(state.reason)
        setFailed(state.file === undefined)
      })
      .catch(() => {
        if (current) setFailed(true)
      })
    return () => {
      current = false
    }
  }, [api, sessionId, path, checkoutId, refreshKey, reads])

  const refresh = useCallback(() => {
    setFile(undefined)
    setFailed(false)
    setReason(undefined)
    setReads((held) => held + 1)
  }, [])

  return { file, failed, reason, refresh }
}
