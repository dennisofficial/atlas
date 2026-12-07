import type { AssistantMessage, Message } from './message'

const latestAssistantIndexOf = (messages: readonly Message[]): number =>
  messages.findLastIndex((message) => message.role === 'assistant')

export const latestAssistantLayoutOf = (messages: readonly Message[]): readonly string[] => {
  const latest = messages[latestAssistantIndexOf(messages)]
  return latest?.role === 'assistant' ? latest.content.map((part) => part.type) : []
}

export function withoutLatestReasoning(messages: readonly Message[]): Message[] | undefined {
  const index = latestAssistantIndexOf(messages)
  const latest = messages[index]
  if (latest?.role !== 'assistant') return undefined
  if (!latest.content.some((part) => part.type === 'reasoning')) return undefined

  const spoken: AssistantMessage = {
    ...latest,
    content: latest.content.filter((part) => part.type !== 'reasoning'),
  }
  const replacement = spoken.content.length === 0 ? [] : [spoken]
  return [...messages.slice(0, index), ...replacement, ...messages.slice(index + 1)]
}
