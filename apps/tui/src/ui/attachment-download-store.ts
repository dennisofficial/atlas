import {
  attachmentSourceOf,
  type FileSnapshot,
  fileSnapshotOf,
  snapshotHrefOf,
} from '@dltech/atlas-client/transcript'
import type { Attachment } from '@dltech/atlas-core'

export type AttachmentRemoteSource =
  | { kind: 'snapshot'; snapshot: FileSnapshot }
  | { kind: 'upload'; pathname: string }
  | { kind: 'media'; hash: string }

export type AttachmentDownloadSession = {
  sessionId: string
  downloadUpload(input: {
    threadId: string
    pathname: string
  }): Promise<{ found: boolean; downloadUrl?: string | undefined }>
  mediaUrl?(input: { sessionId: string; hash: string }): Promise<{ url: string }>
}

let held: AttachmentDownloadSession | undefined

export const applyAttachmentDownloadSession = (
  next: AttachmentDownloadSession | undefined,
): void => {
  held = next
}

export const remoteSourceOf = (args: {
  attachment: Attachment
  allowLive: boolean
}): AttachmentRemoteSource | undefined => {
  const snapshot = fileSnapshotOf({ attachment: args.attachment, allowLive: args.allowLive })
  if (snapshot !== undefined) return { kind: 'snapshot', snapshot }
  const source = attachmentSourceOf(args.attachment)
  if (source.kind === 'upload') return { kind: 'upload', pathname: source.pathname }
  if (source.kind === 'media' && source.hash !== '') return { kind: 'media', hash: source.hash }
  return undefined
}

export const remoteSourceKeyOf = (source: AttachmentRemoteSource): string => {
  if (source.kind === 'snapshot') {
    return `snapshot:${source.snapshot.uploadId}:${source.snapshot.source ?? ''}`
  }
  return source.kind === 'upload' ? `upload:${source.pathname}` : `media:${source.hash}`
}

export const attachmentSourceUrlOf = async (
  source: AttachmentRemoteSource,
): Promise<string | undefined> => {
  const session = held
  if (session === undefined) return undefined
  try {
    if (source.kind === 'snapshot') {
      return snapshotHrefOf({ sessionId: session.sessionId, snapshot: source.snapshot })
    }
    if (source.kind === 'upload') {
      const reply = await session.downloadUpload({
        threadId: session.sessionId,
        pathname: source.pathname,
      })
      return reply.found ? reply.downloadUrl : undefined
    }
    const mediaUrl = session.mediaUrl
    if (mediaUrl === undefined) return undefined
    const reply = await mediaUrl({ sessionId: session.sessionId, hash: source.hash })
    return reply.url
  } catch {
    return undefined
  }
}
