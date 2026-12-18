import { EFinishReason, transcriptOfRange, type Event } from '@dltech/atlas-core'

export const FALLBACK_MESSAGES_CHARS = 20_000
export const FALLBACK_TRANSCRIPT_CHARS = 60_000
const MESSAGE_LINE_CHARS = 8_000
const TRANSCRIPT_LINE_CHARS = 2_000

export const needsFallbackBrief = (args: { text: string; finishReason: EFinishReason }): boolean =>
  args.text.length === 0 || args.finishReason === EFinishReason.ContentFilter

const causeOf = (finishReason: EFinishReason): string =>
  finishReason === EFinishReason.ContentFilter
    ? "the model's content filter blocked the handoff brief"
    : 'the model returned an empty handoff brief'

const tailOf = (args: { text: string; limit: number }): string => {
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
}): string {
  const { events, fromSeq, throughSeq } = args
  const messages = transcriptOfRange({
    events: events.filter((event) => event.type === 'user-said'),
    fromSeq,
    throughSeq,
    payloadLimit: MESSAGE_LINE_CHARS,
  })
  const transcript = transcriptOfRange({
    events,
    fromSeq,
    throughSeq,
    payloadLimit: TRANSCRIPT_LINE_CHARS,
  })
  const intro = `Atlas wrote this handoff without a model, because ${causeOf(args.finishReason)}. It holds the rotation instructions, the messages since the last rotation and the end of the transcript. Check the repository, the task list and the context directory before you go on.`
  return [
    intro,
    sectionOf({ title: 'Rotation instructions', body: args.instructions?.trim() ?? '' }),
    sectionOf({
      title: 'Messages since the last rotation',
      body: tailOf({ text: messages, limit: FALLBACK_MESSAGES_CHARS }),
    }),
    sectionOf({
      title: 'End of the transcript',
      body: tailOf({ text: transcript, limit: FALLBACK_TRANSCRIPT_CHARS }),
    }),
  ].join('')
}
