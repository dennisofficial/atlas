import type { Attachment } from '@dltech/atlas-core'
import { fileSnapshotOf } from '@dltech/atlas-client/transcript'
import { router } from 'expo-router'
import { useCallback, useMemo } from 'react'

import { useAuth } from '../../auth/auth-provider'
import { type AttachmentView, sourceOf } from '../attachment-views'
import { openFile, openStoredFile } from '../files/open-file'
import { snapshotFileHrefOf } from '../files/snapshot-link'
import { attachmentImageKeyOf } from '../photos/gallery'
import { useImageOpener } from './transcript-gallery'

export type AttachmentOpen = {
  open: (view: AttachmentView) => void
  openImage: (view: AttachmentView) => void
}

export const useAttachmentOpen = (args: {
  threadId: string | undefined
  sessionId: string | undefined
  allowLive: boolean
  attachments: readonly Attachment[]
}): AttachmentOpen => {
  const { api } = useAuth()
  const { threadId, sessionId, allowLive } = args
  const openGalleryImage = useImageOpener()
  const attachmentOf = useMemo(
    () => new Map(args.attachments.map((attachment) => [attachment.id, attachment])),
    [args.attachments],
  )

  const open = useCallback(
    (view: AttachmentView): void => {
      const attachment = attachmentOf.get(view.id)
      if (attachment?.reference && sessionId !== undefined) {
        const snapshot = fileSnapshotOf({ attachment, allowLive })
        if (snapshot !== undefined) {
          router.push(snapshotFileHrefOf({ sessionId, snapshot }))
          return
        }
      }
      const source = attachment === undefined ? undefined : sourceOf(attachment)
      if (source?.kind !== 'fetch' || threadId === undefined || api === undefined) {
        openFile(view.uri)
        return
      }
      const pathname = source.pathname
      void openStoredFile(async () => {
        const reply = await api.composerUploads.download.mutate({ threadId, pathname })
        return reply.found ? reply.downloadUrl : undefined
      })
    },
    [allowLive, api, attachmentOf, sessionId, threadId],
  )

  const openImage = useCallback(
    (view: AttachmentView): void => {
      if (view.uri === undefined) return
      openGalleryImage({
        id: attachmentImageKeyOf(view.id),
        photo: { uri: view.uri, name: view.name, mediaType: view.mediaType, size: view.size },
      })
    },
    [openGalleryImage],
  )

  return { open, openImage }
}
