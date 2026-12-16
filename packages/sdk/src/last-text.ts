import { EFinishReason, type Event, type RecordEvent } from '@dltech/atlas-core'

export const finalReply = (args: {
  events: readonly Event[]
  runId: string
}): { seq: number; text: string } | undefined => {
  const row = args.events.findLast(
    (event) => event.runId === args.runId && event.type === 'assistant-said',
  )
  if (row?.type !== 'assistant-said' || row.interrupted || row.finish === EFinishReason.ToolCalls)
    return undefined
  const text = textOf(row)
  return text === undefined ? undefined : { text, seq: row.seq }
}

const textOf = (event: RecordEvent | Event): string | undefined => {
  if (event.type !== 'assistant-said') return undefined
  const text = event.parts.flatMap((part) => (part.type === 'text' ? [part.text] : [])).join('')
  return text === '' ? undefined : text
}

export const lastAssistantText = (events: readonly RecordEvent[]): string | undefined => {
  for (let index = events.length - 1; index >= 0; index -= 1) {
    const event = events[index]
    if (event === undefined) continue
    const text = textOf(event)
    if (text !== undefined) return text
  }
  return undefined
}
