import { describe, expect, it } from 'bun:test'

import {
  ANTHROPIC_PROVIDER_ID,
  CACHE_BREAKPOINT_BUDGET,
  cacheBreakpoints,
} from '../../assembly/annotators/cache-breakpoints'
import type { Assembled, AssembledMessage } from '../../assembly/assembled'
import type { RuleContext } from '../../assembly/rule'
import { UNSETTLED_CALL } from '../../assembly/rules/messages-from-events'
import { contextFor } from '../../assembly/__tests__/log-fixture'
import { toEventId } from '../../events/ids'
import type { ReasoningPart, TextPart, ToolCallPart } from '../../message/parts'
import type { ProviderOptions } from '../../provider'
import { advisorRequestOf } from '../request'

const anthropicContext = (): RuleContext => ({
  ...contextFor({ events: [] }),
  provider: { id: ANTHROPIC_PROVIDER_ID, modelId: 'claude-opus-5' },
})

const entry = (message: AssembledMessage['message'], seq: number): AssembledMessage => ({
  message,
  origin: { eventId: toEventId(`event-${seq}`), seq },
})

const said = (text: string, seq: number): AssembledMessage =>
  entry({ role: 'user', content: [{ type: 'text', text }] }, seq)

const assistant = (
  seq: number,
  content: readonly (TextPart | ReasoningPart | ToolCallPart)[],
): AssembledMessage => entry({ role: 'assistant', content }, seq)

const result = (args: {
  seq: number
  callId: string
  output: { type: 'text'; value: string } | { type: 'error-text'; value: string }
}): AssembledMessage =>
  entry(
    {
      role: 'tool',
      content: [
        {
          type: 'tool-result',
          toolCallId: args.callId,
          toolName: 'advisor',
          output: args.output,
        },
      ],
    },
    args.seq,
  )

const advisorCall = (seq: number, callId: string): AssembledMessage =>
  assistant(seq, [{ type: 'tool-call', toolCallId: callId, toolName: 'advisor', input: {} }])

const exchange = (turns: number): AssembledMessage[] =>
  Array.from({ length: turns }, (_unused, index) => [
    said(`turn ${index}`, index * 2 + 1),
    assistant(index * 2 + 2, [{ type: 'text', text: `answer ${index}` }]),
  ]).flat()

const SYSTEM = [{ text: 'the system prompt' }]

const trimmedOf = (messages: readonly AssembledMessage[], question: string): Assembled =>
  advisorRequestOf({
    assembled: { system: SYSTEM, messages },
    question,
    keepReasoning: false,
  })

const annotated = (assembled: Assembled): Assembled =>
  cacheBreakpoints()(assembled, [], anthropicContext())

const ask = (messages: readonly AssembledMessage[], question: string): Assembled =>
  annotated(trimmedOf(messages, question))

const cacheControlOf = (options: ProviderOptions | undefined): unknown =>
  options?.[ANTHROPIC_PROVIDER_ID]?.cacheControl

type MarkedPosition = { messageIndex: number; partIndex: number }

const markedPositions = (assembled: Assembled): MarkedPosition[] => {
  const marked: MarkedPosition[] = []
  for (const [messageIndex, item] of assembled.messages.entries()) {
    for (const [partIndex, part] of item.message.content.entries()) {
      if (cacheControlOf(part.providerOptions) !== undefined)
        marked.push({ messageIndex, partIndex })
    }
  }
  return marked
}

const breakpointCount = (assembled: Assembled): number =>
  assembled.system.filter((block) => cacheControlOf(block.providerOptions) !== undefined).length +
  markedPositions(assembled).length

const tailPosition = (assembled: Assembled): MarkedPosition | undefined =>
  markedPositions(assembled).at(-1)

describe('the breakpoints of an advisor request', () => {
  it('marks the last message before the question in a short transcript', () => {
    const request = ask(
      [
        said('do the work', 1),
        assistant(2, [
          { type: 'text', text: 'asking the advisor' },
          { type: 'tool-call', toolCallId: 'c1', toolName: 'advisor', input: {} },
        ]),
        result({ seq: 3, callId: 'c1', output: { type: 'error-text', value: UNSETTLED_CALL } }),
      ],
      'is this right?',
    )

    expect(request.messages).toHaveLength(3)
    expect(request.messages.at(-1)?.volatile).toBe(true)
    expect(tailPosition(request)).toEqual({ messageIndex: 1, partIndex: 0 })
    expect(markedPositions(request)).not.toContainEqual({ messageIndex: 2, partIndex: 0 })
    expect(breakpointCount(request)).toBe(2)
  })

  it('keeps the stable tail and the budget in a long transcript', () => {
    const request = ask([...exchange(30), advisorCall(61, 'c1')], 'is this right?')

    expect(request.messages.at(-1)?.volatile).toBe(true)
    expect(tailPosition(request)).toEqual({ messageIndex: 59, partIndex: 0 })
    expect(markedPositions(request)).not.toContainEqual({ messageIndex: 60, partIndex: 0 })
    expect(breakpointCount(request)).toBeLessThanOrEqual(CACHE_BREAKPOINT_BUDGET)
  })

  it('marks the same earlier prefix for two successive advisor requests', () => {
    const history = exchange(20)
    const firstTrimmed = trimmedOf([...history, advisorCall(41, 'c1')], 'is this right?')
    const secondTrimmed = trimmedOf(
      [
        ...history,
        assistant(41, [
          { type: 'text', text: 'asking the advisor' },
          { type: 'tool-call', toolCallId: 'c1', toolName: 'advisor', input: {} },
        ]),
        result({ seq: 42, callId: 'c1', output: { type: 'text', value: 'the advice' } }),
        said('and now?', 43),
        assistant(44, [{ type: 'text', text: 'working' }]),
        advisorCall(45, 'c2'),
      ],
      'is this still right?',
    )
    const first = annotated(firstTrimmed)
    const second = annotated(secondTrimmed)

    const sharedPrefix = firstTrimmed.messages.length - 1
    expect(secondTrimmed.messages.slice(0, sharedPrefix)).toEqual(
      firstTrimmed.messages.slice(0, sharedPrefix),
    )

    const firstMarks = markedPositions(first).filter(
      (position) => position.messageIndex < sharedPrefix,
    )
    expect(firstMarks.length).toBeGreaterThan(1)
    for (const position of firstMarks.slice(0, -1)) {
      expect(markedPositions(second)).toContainEqual(position)
    }
    expect(tailPosition(second)).toEqual({ messageIndex: second.messages.length - 2, partIndex: 0 })
  })
})
