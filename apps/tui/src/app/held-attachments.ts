import {
  MAX_INLINE_BYTES,
  SUPPORTED_IMAGE_MEDIA_TYPES,
  type Attachment,
  type SaidUpload,
} from '@dltech/atlas-core'
import { restorePlanOf } from '@dltech/atlas-client/session'

import type { ClipboardImage } from '../ui/clipboard-image'

export type HeldAttachment = {
  id: string
  path: string
  name: string
  mediaType: string
  byteLength: number
  status: 'uploading' | 'ready' | 'failed'
  media?: { hash: string } | undefined
  upload?: SaidUpload | undefined
  restored?: boolean | undefined
}

export type AttachmentPayload = {
  media: readonly Attachment[]
  uploads: readonly SaidUpload[]
}

export const inlineableOf = (image: ClipboardImage): boolean =>
  image.byteLength <= MAX_INLINE_BYTES &&
  SUPPORTED_IMAGE_MEDIA_TYPES.some((type) => type === image.mediaType)

export const attachmentsOfHeld = (held: readonly HeldAttachment[]): readonly Attachment[] =>
  held.flatMap((entry) => {
    if (entry.status !== 'ready' || entry.media === undefined) return []
    return [
      {
        id: `media:${entry.media.hash}`,
        name: entry.name,
        mediaType: entry.mediaType,
        size: entry.byteLength,
        content: { store: 'media', hash: entry.media.hash },
      } satisfies Attachment,
    ]
  })

export const restoredAttachmentsOf = (
  attachments: readonly Attachment[],
): readonly HeldAttachment[] => {
  const plan = restorePlanOf(attachments)

  return [
    ...plan.media.map(
      (entry): HeldAttachment => ({
        id: `media:${entry.hash}`,
        path: `media:${entry.hash}`,
        name: entry.name,
        mediaType: entry.mediaType,
        byteLength: entry.size,
        status: 'ready',
        media: { hash: entry.hash },
        restored: true,
      }),
    ),
    ...plan.uploads.map(
      (upload): HeldAttachment => ({
        id: `upload:${upload.uploadId}`,
        path: upload.pathname,
        name: upload.name,
        mediaType: upload.mediaType,
        byteLength: upload.size,
        status: 'ready',
        upload,
        restored: true,
      }),
    ),
  ]
}
