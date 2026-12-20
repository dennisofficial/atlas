import type { UIMessageChunk } from 'ai'

import type { Redact } from '../redact'
import { redactedText } from './ui-chunks'

export const STREAM_NOTICE_TEXT = 'A stored event could not be sent.'

/** The notice a transport-loss marker carries, with how many events it stands for, if any. */
export const streamNoticeOf = (item: { type: string }): string | undefined => {
  if (item.type !== 'stream-error') return undefined
  const message = (item as { message?: unknown }).message
  const dropped = (item as { dropped?: unknown }).dropped
  const text = typeof message === 'string' && message !== '' ? message : STREAM_NOTICE_TEXT
  return typeof dropped === 'number' && dropped > 0
    ? `${text} (${String(dropped)} event(s) dropped)`
    : text
}

/** The chunk a transport-loss marker becomes: one visible error, or nothing for another event. */
export const noticeChunkOf = (args: {
  item: { type: string }
  redact: Redact
}): UIMessageChunk[] => {
  const notice = streamNoticeOf(args.item)
  if (notice === undefined) return []
  return [
    {
      type: 'error',
      errorText: redactedText({ redact: args.redact, kind: 'text', text: notice }),
    },
  ]
}
