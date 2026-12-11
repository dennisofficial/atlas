import type { RecordEvent } from '@dltech/atlas-core'

const textOf = (event: RecordEvent): string | undefined => {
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
