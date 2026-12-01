import { attachmentIsImage, attachmentUriOf } from '@dltech/atlas-client/transcript'
import type { Attachment } from '@dltech/atlas-core'
import type { MessageAttachment } from '@dltech/atlas-ui/ai/message-images'

const NO_ATTACHMENTS: readonly Attachment[] = Object.freeze([])
const NO_VIEWS: readonly MessageAttachment[] = Object.freeze([])

export function attachmentViewsOf(args: {
  attachments: readonly Attachment[] | undefined
  urls: ReadonlyMap<string, string>
}): readonly MessageAttachment[] {
  const attachments = args.attachments ?? NO_ATTACHMENTS
  if (attachments.length === 0) return NO_VIEWS
  return attachments.map((attachment) => {
    const uri = attachmentUriOf({ attachment, sources: args.urls })
    if (uri === undefined) return { id: attachment.id, name: attachment.name }
    return attachmentIsImage(attachment)
      ? { id: attachment.id, name: attachment.name, src: uri }
      : { id: attachment.id, name: attachment.name, href: uri }
  })
}
