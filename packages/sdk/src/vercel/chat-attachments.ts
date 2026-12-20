import type { RecordEvent } from '@dltech/atlas-core'

import type { ChatPart } from './chat-types'

type SaidRow = Extract<RecordEvent, { type: 'user-said' }>

const filePartOf = (args: {
  mediaType: string
  filename: string | undefined
  data: string
}): ChatPart => ({
  type: 'file',
  mediaType: args.mediaType,
  url: `data:${args.mediaType};base64,${args.data}`,
  ...(args.filename === undefined ? {} : { filename: args.filename }),
})

const saidPartOf = (args: {
  mediaType: string
  filename: string | undefined
  data: string | undefined
}): ChatPart | undefined =>
  args.data === undefined
    ? undefined
    : filePartOf({ mediaType: args.mediaType, filename: args.filename, data: args.data })

/** The inline images, files and attachments of one stored message, as file parts. */
export const attachmentPartsOf = (row: SaidRow): ChatPart[] => {
  const parts: ChatPart[] = []
  for (const image of row.images ?? []) {
    const part = saidPartOf({ mediaType: image.mediaType, filename: image.path, data: image.data })
    if (part !== undefined) parts.push(part)
  }
  for (const file of row.files ?? []) {
    const part = saidPartOf({
      mediaType: file.mediaType,
      filename: file.filename ?? file.path,
      data: file.data,
    })
    if (part !== undefined) parts.push(part)
  }
  for (const attachment of row.attachments ?? []) {
    const part = saidPartOf({
      mediaType: attachment.mediaType,
      filename: attachment.name,
      data: attachment.content.store === 'inline' ? attachment.content.data : undefined,
    })
    if (part !== undefined) parts.push(part)
  }
  return parts
}
