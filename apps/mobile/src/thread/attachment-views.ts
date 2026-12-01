import {
  attachmentFetchesOf,
  attachmentSourceOf,
  attachmentUriOf,
} from '@dltech/atlas-client/transcript'
import { isImage, type Attachment } from '@dltech/atlas-core'

export type AttachmentSource =
  | { kind: 'ready'; uri: string }
  | { kind: 'fetch'; key: string; pathname: string }
  | { kind: 'media'; key: string; hash: string }
  | { kind: 'unavailable' }

export type FetchableSource =
  | { kind: 'upload'; key: string; pathname: string }
  | { kind: 'media'; key: string; hash: string }

export type AttachmentView = {
  key: string
  id: string
  name: string
  mediaType: string
  size: number
  image: boolean
  uri: string | undefined
}

export function sourceOf(attachment: Attachment): AttachmentSource {
  const source = attachmentSourceOf(attachment)
  return source.kind === 'upload'
    ? { kind: 'fetch', key: source.key, pathname: source.pathname }
    : source
}

export const fetchableOf = (attachments: readonly Attachment[]): FetchableSource[] =>
  attachmentFetchesOf(attachments).map((source) =>
    source.kind === 'upload'
      ? { kind: 'upload', key: source.key, pathname: source.pathname }
      : { kind: 'media', key: source.key, hash: source.hash },
  )

export const viewsOf = (args: {
  attachments: readonly Attachment[]
  sources: ReadonlyMap<string, string>
}): AttachmentView[] =>
  args.attachments.map((attachment, index) => ({
    key: `${attachment.id}:${index}`,
    id: attachment.id,
    name: attachment.name,
    mediaType: attachment.mediaType,
    size: attachment.size,
    image: isImage(attachment),
    uri: attachmentUriOf({ attachment, sources: args.sources }),
  }))
