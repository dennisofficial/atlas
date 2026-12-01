import { useEffect } from 'react'

import {
  applyAttachmentDownloadSession,
  type AttachmentDownloadSession,
} from './attachment-download-store'

type AttachmentDownloadApi = Pick<AttachmentDownloadSession, 'downloadUpload'>

export function useAttachmentDownloadSession(args: {
  api: AttachmentDownloadApi
  sessionId: string
}): void {
  const { api, sessionId } = args
  useEffect(() => {
    applyAttachmentDownloadSession({ sessionId, downloadUpload: api.downloadUpload })
    return () => applyAttachmentDownloadSession(undefined)
  }, [api, sessionId])
}
