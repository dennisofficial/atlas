import { attachmentSourceOf } from '@dltech/atlas-client/transcript'
import type { Attachment } from '@dltech/atlas-core'

import { fetchContextFile } from '@/features/sessions/data/context-files'
import { contextPathOf } from '@/features/sessions/panel/pane-open'
import { api, cloudCall } from '@/lib/api-client'

import { mediaUrls } from './media-urls'
import { EGallerySource, type GallerySource } from './transcript-gallery'

const attachmentUrlOf = async (args: {
  sessionId: string
  attachment: Attachment
}): Promise<string | undefined> => {
  const source = attachmentSourceOf(args.attachment)
  if (source.kind === 'ready') return source.uri
  if (source.kind === 'media')
    return mediaUrls.urlOf({ sessionId: args.sessionId, hash: source.hash })
  const reply = await cloudCall(
    api.composerUploads.download.mutate({ threadId: args.sessionId, pathname: source.pathname }),
  )
  return reply.found ? reply.downloadUrl : undefined
}

const contextUrlOf = async (args: {
  sessionId: string
  path: string
}): Promise<string | undefined> => {
  const contextPath = contextPathOf({ path: args.path, sessionId: args.sessionId })
  if (contextPath === undefined) return undefined
  const read = await fetchContextFile({ sessionId: args.sessionId, path: contextPath })
  return read.file.type === 'image' ? read.file.url : undefined
}

export function gallerySourceUrlOf(args: {
  sessionId: string
  source: GallerySource
}): Promise<string | undefined> {
  const { sessionId, source } = args
  switch (source.kind) {
    case EGallerySource.Picture:
      return mediaUrls.urlOf({ sessionId, hash: source.picture.media.hash })
    case EGallerySource.Attachment:
      return attachmentUrlOf({ sessionId, attachment: source.attachment })
    case EGallerySource.Context:
      return contextUrlOf({ sessionId, path: source.path })
  }
}
