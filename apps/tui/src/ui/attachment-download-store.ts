import {
  attachmentSourceOf,
  type FileSnapshot,
  fileSnapshotOf,
  snapshotHrefOf,
} from '@dltech/atlas-client/transcript'
import type { Attachment } from '@dltech/atlas-core'

export type AttachmentFileSource =
  | { kind: 'upload'; pathname: string }
  | { kind: 'media'; hash: string }

export type AttachmentRemoteSource =
  | { kind: 'snapshot'; snapshot: FileSnapshot }
  | AttachmentFileSource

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
  return fileSourceOf(args.attachment)
}

export const remoteSourceKeyOf = (source: AttachmentRemoteSource): string => {
  if (source.kind === 'snapshot') {
    return `snapshot:${source.snapshot.uploadId}:${source.snapshot.source ?? ''}`
  }
  return source.kind === 'upload' ? `upload:${source.pathname}` : `media:${source.hash}`
}

export const fileSourceOf = (attachment: Attachment): AttachmentFileSource | undefined => {
  const source = attachmentSourceOf(attachment)
  if (source.kind === 'upload') return { kind: 'upload', pathname: source.pathname }
  if (source.kind === 'media' && source.hash !== '') return { kind: 'media', hash: source.hash }
  return undefined
}

export const signedUrlOf = async (source: AttachmentFileSource): Promise<string> => {
  const session = held
  if (session === undefined) throw new Error('no session is open')
  if (source.kind === 'upload') {
    const reply = await session.downloadUpload({
      threadId: session.sessionId,
      pathname: source.pathname,
    })
    if (reply.found && reply.downloadUrl !== undefined) return reply.downloadUrl
    throw new Error('the file is no longer stored')
  }
  const mediaUrl = session.mediaUrl
  if (mediaUrl === undefined) throw new Error('this session cannot download media')
  const reply = await mediaUrl({ sessionId: session.sessionId, hash: source.hash })
  return reply.url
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
    return await signedUrlOf(source)
  } catch {
    return undefined
  }
}
