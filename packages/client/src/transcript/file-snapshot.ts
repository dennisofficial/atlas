import {
  EAttachmentStore,
  isImage,
  isSafeFileName,
  isVideo,
  type Attachment,
} from '@dltech/atlas-core'
import { z } from 'zod'

export type FileSnapshot = { uploadId: string; name: string; source?: string | undefined }

export function fileSnapshotOf(args: {
  attachment: Attachment
  allowLive: boolean
}): FileSnapshot | undefined {
  const { content, name, source } = args.attachment
  if (content.store !== EAttachmentStore.Upload || source === undefined) return undefined
  const { uploadId } = content
  return args.allowLive ? { uploadId, name, source } : { uploadId, name }
}

export const needsTranscriptUrl = (attachment: Attachment): boolean =>
  !attachment.reference ||
  isImage(attachment) ||
  isVideo(attachment) ||
  fileSnapshotOf({ attachment, allowLive: false }) === undefined

export function snapshotHrefOf(args: { sessionId: string; snapshot: FileSnapshot }): string {
  const { uploadId, name, source } = args.snapshot
  const params = new URLSearchParams({ snapshot: uploadId, name })
  if (source !== undefined) params.set('source', source)
  return `https://byatlas.io/sessions/${encodeURIComponent(args.sessionId)}?${params}`
}

const snapshotId = z.guid()

export function snapshotFromSearch(search: Pick<URLSearchParams, 'get'>): FileSnapshot | undefined {
  const uploadId = search.get('snapshot')
  const name = search.get('name')
  if (!uploadId || !snapshotId.safeParse(uploadId).success || !name || !isSafeFileName(name))
    return undefined
  const source = search.get('source')
  return source ? { uploadId, name, source } : { uploadId, name }
}
