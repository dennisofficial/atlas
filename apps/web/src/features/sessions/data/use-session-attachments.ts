import { useCallback, useMemo } from 'react'
import { toast } from 'sonner'

import type { useComposerAttachments } from '@/features/threads/data/use-composer-attachments'

import type { Attachment } from '@dltech/atlas-core'
import { TOO_MANY_FILES } from '@dltech/atlas-client/session'

import { routeAttachments } from './session-attachments'
import { restorePlanOf } from '@dltech/atlas-client/session'
import { useSessionMedia } from './use-session-media'

export function useSessionAttachments({
  files,
}: {
  files: ReturnType<typeof useComposerAttachments>
}) {
  const attachAsFile = useCallback((file: File) => files.attach([file]), [files.attach])
  const media = useSessionMedia({ onUnreadable: attachAsFile })
  const mediaChips = media.composerProps.attachments
  const fileChips = files.composerProps.attachments
  const heldCount = mediaChips.length + fileChips.length

  const attach = useCallback(
    (picked: File[]): void => {
      const routed = routeAttachments({ files: picked, held: heldCount })
      if (routed.droppedOverflow) toast.error(TOO_MANY_FILES)
      if (routed.images.length > 0) media.attach(routed.images)
      if (routed.others.length > 0) files.attach(routed.others)
    },
    [heldCount, media.attach, files.attach],
  )

  const remove = useCallback(
    (id: string) => {
      media.remove(id)
      files.remove(id)
    },
    [media.remove, files.remove],
  )

  const retry = useCallback(
    (id: string) => {
      media.retry(id)
      files.retry(id)
    },
    [media.retry, files.retry],
  )

  const clear = useCallback(() => {
    media.clear()
    files.clear()
  }, [media.clear, files.clear])

  const restore = useCallback(
    (args: {
      attachments: readonly Attachment[]
      previewOf: (hash: string) => Promise<string>
    }) => {
      const plan = restorePlanOf(args.attachments)
      media.restore({ media: plan.media, previewOf: args.previewOf })
      files.restore({ uploads: plan.uploads, images: plan.images })
    },
    [media.restore, files.restore],
  )

  const attachments = useMemo(() => [...mediaChips, ...fileChips], [mediaChips, fileChips])

  const checkSendable = (): boolean => media.checkSendable() && files.checkSendable()

  return {
    media: media.media,
    uploads: files.uploads,
    uploading: media.uploading || files.uploading,
    attach,
    remove,
    retry,
    clear,
    restore,
    checkSendable,
    composerProps: {
      attachments,
      onAttachFiles: attach,
      onRemoveAttachment: remove,
      onRetryAttachment: retry,
    },
  }
}
