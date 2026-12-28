import {
  EFinishReason,
  transcriptOfRange,
  transcriptReserveCharsOf,
  type Event,
} from '@dltech/atlas-core'

export const FALLBACK_MESSAGES_CHARS = 20_000
export const FALLBACK_TRANSCRIPT_CHARS = 60_000
export const FALLBACK_WINDOW_SHARE = 0.5
export const FALLBACK_OVERFLOW_CAUSE =
  'the context was too large for the model to write the handoff brief'
const TRANSCRIPT_LINE_CHARS = 2_000

export const needsFallbackBrief = (args: { text: string; finishReason: EFinishReason }): boolean =>
  args.text.length === 0 || args.finishReason === EFinishReason.ContentFilter

const causeOf = (finishReason: EFinishReason): string =>
  finishReason === EFinishReason.ContentFilter
    ? "the model's content filter blocked the handoff brief"
    : 'the model returned an empty handoff brief'

const tailOf = (args: { text: string; limit: number }): string => {
  if (args.limit <= 0) return ''
  if (args.text.length <= args.limit) return args.text
  const cut = args.text.slice(-args.limit)
  const lineStart = cut.indexOf('\n')
  return `[earlier lines left out]\n${lineStart === -1 ? cut : cut.slice(lineStart + 1)}`
}

const sectionOf = (args: { title: string; body: string }): string =>
  args.body.length === 0 ? '' : `\n\n## ${args.title}\n\n${args.body}`

export function fallbackBriefOf(args: {
  events: readonly Event[]
  fromSeq: number
  throughSeq: number
  finishReason: EFinishReason
  instructions?: string | undefined
  cause?: string | undefined
  windowTokens?: number | null | undefined
  carriedChars?: number | undefined
  charsPerToken?: number | undefined
}): string {
  const { events, fromSeq, throughSeq } = args
  const messages = transcriptOfRange({
    events: events.filter((event) => event.type === 'user-said'),
    fromSeq,
    throughSeq,
  })
  const reserve = transcriptReserveCharsOf({
    windowTokens: args.windowTokens,
    carriedChars: args.carriedChars,
    charsPerToken: args.charsPerToken,
  })
  const room = Math.floor(reserve * FALLBACK_WINDOW_SHARE)
  const messagesLimit = Math.min(
    messages.length,
    Number.isFinite(room) ? room : FALLBACK_MESSAGES_CHARS,
  )
  const transcriptLimit = Math.max(0, Math.min(FALLBACK_TRANSCRIPT_CHARS, room - messagesLimit))
  const transcript = transcriptOfRange({
    events,
    fromSeq,
    throughSeq,
    payloadLimit: TRANSCRIPT_LINE_CHARS,
  })
  const cause = args.cause ?? causeOf(args.finishReason)
  const intro = `Atlas wrote this handoff without a model, because ${cause}. It holds the rotation instructions, the messages since the last rotation and the end of the transcript. Check the repository, the task list and the context directory before you go on.`
  return [
    intro,
    sectionOf({ title: 'Rotation instructions', body: args.instructions?.trim() ?? '' }),
    sectionOf({
      title: 'Messages since the last rotation',
      body: tailOf({ text: messages, limit: messagesLimit }),
    }),
    sectionOf({
      title: 'End of the transcript',
      body: tailOf({ text: transcript, limit: transcriptLimit }),
    }),
  ].join('')
}
