import { useEffect } from 'react'

import {
  applyAttachmentDownloadSession,
  type AttachmentDownloadSession,
} from './attachment-download-store'

type AttachmentDownloadApi = Pick<AttachmentDownloadSession, 'downloadUpload'> &
  Partial<Pick<AttachmentDownloadSession, 'mediaUrl'>>

export function useAttachmentDownloadSession(args: {
  api: AttachmentDownloadApi
  sessionId: string
}): void {
  const { api, sessionId } = args
  const mediaUrl = api.mediaUrl
  useEffect(() => {
    applyAttachmentDownloadSession({
      sessionId,
      downloadUpload: api.downloadUpload,
      ...(mediaUrl === undefined ? {} : { mediaUrl }),
    })
    return () => applyAttachmentDownloadSession(undefined)
  }, [api, sessionId, mediaUrl])
}
