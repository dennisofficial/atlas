import { compactionWatermark } from '../../compaction/watermark'
import type { Message } from '../../message/message'
import type { AssembledMessage } from '../assembled'
import { defineRule, type Rule } from '../rule'

const ELLIPSIS = '…'

const clipped = (value: string, limit: number): string =>
  value.length <= limit ? value : `${value.slice(0, limit)}${ELLIPSIS}`

const clipMessage = (message: Message, limit: number): Message => {
  if (message.role !== 'tool') return message
  return {
    ...message,
    content: message.content.map((part) => {
      if (part.type !== 'tool-result') return part
      const { output } = part
      if (output.type !== 'text' && output.type !== 'error-text') return part
      return { ...part, output: { ...output, value: clipped(output.value, limit) } }
    }),
  }
}

const clipEntry = (args: {
  entry: AssembledMessage
  throughSeq: number
  limit: number
}): AssembledMessage =>
  args.entry.origin.seq <= args.throughSeq
    ? args.entry
    : { ...args.entry, message: clipMessage(args.entry.message, args.limit) }

/** Shortens the tool results kept beside a compaction summary, so a long one costs less context. */
export function clippedToolResults({ limit }: { limit: number }): Rule {
  return defineRule({
    name: 'clippedToolResults',
    apply: (input, ctx) => {
      const watermark = compactionWatermark(ctx.events)
      if (watermark === undefined) return input
      return {
        ...input,
        messages: input.messages.map((entry) =>
          clipEntry({ entry, throughSeq: watermark.throughSeq, limit }),
        ),
      }
    },
  })
}
