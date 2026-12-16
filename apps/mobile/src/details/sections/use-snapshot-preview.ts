import type { ContextMirrorFile } from '@dltech/atlas-protocol'
import { useCallback, useEffect, useState } from 'react'

import { useAuth } from '../../auth/auth-provider'

export type SnapshotPreviewState = {
  file: ContextMirrorFile | undefined
  pathname: string | undefined
  failed: boolean
  refresh: () => void
}

export const useSnapshotPreview = (args: {
  uploadId: string
  name: string
}): SnapshotPreviewState => {
  const { api } = useAuth()
  const { uploadId, name } = args
  const [file, setFile] = useState<ContextMirrorFile | undefined>(undefined)
  const [pathname, setPathname] = useState<string | undefined>(undefined)
  const [failed, setFailed] = useState(false)
  const [reads, setReads] = useState(0)

  useEffect(() => {
    setFile(undefined)
    setPathname(undefined)
    setFailed(false)
    if (api === undefined) {
      setFailed(true)
      return
    }
    let current = true
    api.composerUploads.preview
      .query({ uploadId, name })
      .then((reply) => {
        if (!current) return
        setFile(reply.file)
        setPathname(reply.pathname)
      })
      .catch(() => {
        if (current) setFailed(true)
      })
    return () => {
      current = false
    }
  }, [api, uploadId, name, reads])

  const refresh = useCallback(() => {
    setFile(undefined)
    setPathname(undefined)
    setFailed(false)
    setReads((held) => held + 1)
  }, [])

  return { file, pathname, failed, refresh }
}
