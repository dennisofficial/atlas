import {
  EAttachmentStore,
  inlineData,
  isImage,
  mediaHashOf,
  type Attachment,
} from '@dltech/atlas-core'

export type AttachmentSource =
  | { kind: 'ready'; uri: string }
  | { kind: 'upload'; key: string; pathname: string }
  | { kind: 'media'; key: string; hash: string }

export type AttachmentFetch =
  | Extract<AttachmentSource, { kind: 'upload' }>
  | Extract<AttachmentSource, { kind: 'media' }>

export function attachmentSourceOf(attachment: Attachment): AttachmentSource {
  const inline = inlineData(attachment)
  if (inline !== undefined)
    return { kind: 'ready', uri: `data:${attachment.mediaType};base64,${inline}` }
  if (attachment.content.store === EAttachmentStore.Upload) {
    const pathname = attachment.content.pathname
    return { kind: 'upload', key: `upload:${pathname}`, pathname }
  }
  const hash = mediaHashOf(attachment)
  return { kind: 'media', key: `media:${hash}`, hash: hash ?? '' }
}

export function attachmentFetchesOf(
  attachments: readonly Attachment[],
): readonly AttachmentFetch[] {
  return attachments.flatMap<AttachmentFetch>((attachment) => {
    const source = attachmentSourceOf(attachment)
    return source.kind === 'upload' || source.kind === 'media' ? [source] : []
  })
}

export function attachmentUriOf(args: {
  attachment: Attachment
  sources: ReadonlyMap<string, string>
}): string | undefined {
  const source = attachmentSourceOf(args.attachment)
  if (source.kind === 'ready') return source.uri
  return args.sources.get(source.key)
}

export const attachmentIsImage = (attachment: Attachment): boolean => isImage(attachment)
