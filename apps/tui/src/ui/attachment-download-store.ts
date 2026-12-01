import { attachmentSourceOf } from '@dltech/atlas-client/transcript'
import type { Attachment } from '@dltech/atlas-core'

export type AttachmentRemoteSource =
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

export const remoteSourceOf = (attachment: Attachment): AttachmentRemoteSource | undefined => {
  const source = attachmentSourceOf(attachment)
  if (source.kind === 'upload') return { kind: 'upload', pathname: source.pathname }
  if (source.kind === 'media' && source.hash !== '') return { kind: 'media', hash: source.hash }
  return undefined
}

export const remoteSourceKeyOf = (source: AttachmentRemoteSource): string =>
  source.kind === 'upload' ? `upload:${source.pathname}` : `media:${source.hash}`

export const attachmentSourceUrlOf = async (
  source: AttachmentRemoteSource,
): Promise<string | undefined> => {
  if (held === undefined) return undefined
  try {
    if (source.kind === 'upload') {
      const reply = await held.downloadUpload({
        threadId: held.sessionId,
        pathname: source.pathname,
      })
      return reply.found ? reply.downloadUrl : undefined
    }
    const mediaUrl = held.mediaUrl
    if (mediaUrl === undefined) return undefined
    const reply = await mediaUrl({ sessionId: held.sessionId, hash: source.hash })
    return reply.url
  } catch {
    return undefined
  }
}
