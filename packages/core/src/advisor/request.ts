import type { Assembled, AssembledMessage } from '../assembly/assembled'
import { UNSETTLED_CALL } from '../assembly/rules/messages-from-events'
import type { EventRef } from '../events/envelope'
import { toEventId } from '../events/ids'
import type { ReasoningPart, TextPart, ToolCallPart, ToolResultPart } from '../message/parts'
import { withoutCacheBreakpoints } from './uncached'

export const ADVISOR_INSTRUCTION =
  'You are the advisor. The agent working in this conversation paused to ask you the question below. You see everything it has seen. You cannot call tools. Your reply goes back to the agent as a tool result. Answer the question directly. Point out mistakes, missed evidence and risks in the current approach. Disagree when the evidence supports it. Say what you would do next and why. Be concise and do not repeat the transcript.'

const ADVISOR_ORIGIN: EventRef = { eventId: toEventId('advisor-question'), seq: 0 }

const isUnsettledResult = (part: ToolResultPart): boolean =>
  part.output.type === 'error-text' && part.output.value === UNSETTLED_CALL

const answeredCallsOf = (messages: readonly AssembledMessage[]): ReadonlySet<string> => {
  const answered = new Set<string>()
  for (const { message } of messages) {
    if (message.role !== 'tool') continue
    for (const part of message.content) {
      if (!isUnsettledResult(part)) answered.add(part.toolCallId)
    }
  }
  return answered
}

const keptContentOf = (args: {
  content: readonly (TextPart | ReasoningPart | ToolCallPart)[]
  answered: ReadonlySet<string>
  keepReasoning: boolean
}): readonly (TextPart | ReasoningPart | ToolCallPart)[] =>
  args.content.filter((part) => {
    if (part.type === 'reasoning') return args.keepReasoning
    if (part.type === 'tool-call') return args.answered.has(part.toolCallId)
    return true
  })

const keptResultsOf = (
  parts: readonly ToolResultPart[],
  answered: ReadonlySet<string>,
): readonly ToolResultPart[] => parts.filter((part) => answered.has(part.toolCallId))

const trimmedEntry = (args: {
  entry: AssembledMessage
  answered: ReadonlySet<string>
  keepReasoning: boolean
}): AssembledMessage | undefined => {
  const { message } = args.entry
  if (message.role === 'user') return message.content.length === 0 ? undefined : args.entry
  if (message.role === 'tool') {
    const content = keptResultsOf(message.content, args.answered)
    if (content.length === 0) return undefined
    if (content.length === message.content.length) return args.entry
    return {
      ...args.entry,
      message: {
        role: 'tool',
        content,
        ...(message.providerOptions === undefined
          ? {}
          : { providerOptions: message.providerOptions }),
      },
    }
  }
  const content = keptContentOf({
    content: message.content,
    answered: args.answered,
    keepReasoning: args.keepReasoning,
  })
  if (content.length === 0) return undefined
  if (content.length === message.content.length) return args.entry
  return {
    ...args.entry,
    message: {
      role: 'assistant',
      content,
      ...(message.providerOptions === undefined
        ? {}
        : { providerOptions: message.providerOptions }),
    },
  }
}

const questioned = (args: {
  messages: readonly AssembledMessage[]
  question: string
}): AssembledMessage => ({
  message: {
    role: 'user',
    content: [{ type: 'text', text: `${ADVISOR_INSTRUCTION}\n\nQuestion: ${args.question}` }],
  },
  origin: args.messages.at(-1)?.origin ?? ADVISOR_ORIGIN,
  volatile: true,
})

export function advisorRequestOf(args: {
  assembled: Assembled
  question: string
  keepReasoning: boolean
}): Assembled {
  const answered = answeredCallsOf(args.assembled.messages)
  const messages = args.assembled.messages
    .map((entry) => trimmedEntry({ entry, answered, keepReasoning: args.keepReasoning }))
    .filter((entry): entry is AssembledMessage => entry !== undefined)
  return withoutCacheBreakpoints({
    ...args.assembled,
    messages: [...messages, questioned({ messages, question: args.question })],
  })
}
