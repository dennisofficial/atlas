import type { EventBody } from '../events/body'
import type { RecordEventBody } from '../record/event'

type Weighable = EventBody | RecordEventBody

const str = (value: unknown): string => (typeof value === 'string' ? value : '')

const described = (value: unknown): string => {
  if (typeof value === 'string') return value
  try {
    return JSON.stringify(value) ?? ''
  } catch {
    return ''
  }
}

export const assistantReplyOf = (event: {
  parts: readonly { type: string; text?: string }[]
}): string =>
  event.parts
    .flatMap((part) => (part.type === 'text' && part.text !== undefined ? [part.text] : []))
    .join('')
    .trim()

export function eventTextOf(event: Weighable): string {
  switch (event.type) {
    case 'user-said':
      return str(event.text)
    case 'assistant-said':
      return assistantReplyOf(event)
    case 'tool-called':
      return `${str(event.name)} ${described(event.input)}`
    case 'tool-result':
      return `${str(event.name)} ${event.error?.message ?? described(event.modelText ?? event.output)}`
    case 'tool-denied':
      return `${str(event.name)} ${str(event.reason)}`
    case 'agent-ended':
      return `${str(event.agentType)} ${str(event.intent)} ${str(event.prose)}`
    case 'agent-reported':
      return `${str(event.agentId)} ${str(event.prose)}`
    case 'background-shell-ended':
      return `${str(event.command)} ${str(event.output)}`
    case 'background-shell-matched':
      return `${str(event.command)} ${str(event.pattern)} ${str(event.lines)}`
    case 'background-shell-awaiting-input':
      return `${str(event.command)} ${str(event.output)}`
    case 'service-ended':
      return `${str(event.command)} ${str(event.tail)}`
    case 'history-summarised':
      return str(event.summary)
    case 'nudge':
      return str(event.text)
    case 'context-loaded':
      return str(event.content)
    case 'pr-event':
    case 'run-event':
      return described(event)
    default:
      return ''
  }
}

const ZERO_WEIGHT: ReadonlySet<string> = new Set<string>([
  'turn-started',
  'turn-ended',
  'rotated',
  'history-summarised',
  'nudge',
])

export function eventWeightOf(event: Weighable): number {
  if (ZERO_WEIGHT.has(event.type)) return 0
  const length = eventTextOf(event).length
  if (event.type === 'assistant-said' || event.type === 'user-said') return length
  return Math.max(0, length - 400)
}

export { described }
