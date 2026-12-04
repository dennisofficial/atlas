import { describe, expect, it } from 'bun:test'

import type { Assembled, AssembledMessage } from '../../assembly/assembled'
import { UNSETTLED_CALL } from '../../assembly/rules/messages-from-events'
import { toEventId } from '../../events/ids'
import type { ReasoningPart, TextPart, ToolCallPart } from '../../message/parts'
import { ADVISOR_INSTRUCTION, advisorRequestOf } from '../request'

const originOf = (seq: number): AssembledMessage['origin'] => ({
  eventId: toEventId(`e${seq}`),
  seq,
})

const user = (seq: number, text: string): AssembledMessage => ({
  message: { role: 'user', content: [{ type: 'text', text }] },
  origin: originOf(seq),
})

const assistant = (
  seq: number,
  content: readonly (TextPart | ReasoningPart | ToolCallPart)[],
): AssembledMessage => ({ message: { role: 'assistant', content }, origin: originOf(seq) })

const result = (seq: number, callId: string): AssembledMessage => ({
  message: {
    role: 'tool',
    content: [
      {
        type: 'tool-result',
        toolCallId: callId,
        toolName: 'bash',
        output: { type: 'text', value: 'ok' },
      },
    ],
  },
  origin: originOf(seq),
})

const assembledOf = (messages: readonly AssembledMessage[]): Assembled => ({
  system: [{ text: 'the system prompt' }],
  messages,
})

describe('advisorRequestOf', () => {
  it('keeps the system prompt and the finished transcript in order', () => {
    const assembled = assembledOf([
      user(1, 'do the work'),
      assistant(2, [
        { type: 'text', text: 'working' },
        { type: 'tool-call', toolCallId: 'c1', toolName: 'bash', input: {} },
      ]),
      result(3, 'c1'),
    ])

    const request = advisorRequestOf({
      assembled,
      question: 'is this right?',
      keepReasoning: false,
    })

    expect([...request.system]).toEqual([...assembled.system])
    expect([...request.messages].slice(0, 3)).toEqual([...assembled.messages])
    expect(request.messages).toHaveLength(4)
  })

  it('appends the instruction and the question as the last user message', () => {
    const request = advisorRequestOf({
      assembled: assembledOf([user(1, 'do the work')]),
      question: 'is this right?',
      keepReasoning: false,
    })

    const last = request.messages.at(-1)
    expect(last?.message).toEqual({
      role: 'user',
      content: [{ type: 'text', text: `${ADVISOR_INSTRUCTION}\n\nQuestion: is this right?` }],
    })
  })

  it('drops the tool call that has no result yet', () => {
    const request = advisorRequestOf({
      assembled: assembledOf([
        user(1, 'do the work'),
        assistant(2, [
          { type: 'text', text: 'asking the advisor' },
          { type: 'tool-call', toolCallId: 'c2', toolName: 'advisor', input: {} },
        ]),
      ]),
      question: 'is this right?',
      keepReasoning: false,
    })

    expect(request.messages).toHaveLength(3)
    expect(request.messages[1]?.message).toEqual({
      role: 'assistant',
      content: [{ type: 'text', text: 'asking the advisor' }],
    })
  })

  it('drops the placeholder result assembly writes for an unsettled call', () => {
    const request = advisorRequestOf({
      assembled: assembledOf([
        user(1, 'do the work'),
        assistant(2, [{ type: 'tool-call', toolCallId: 'c2', toolName: 'advisor', input: {} }]),
        {
          message: {
            role: 'tool',
            content: [
              {
                type: 'tool-result',
                toolCallId: 'c2',
                toolName: 'advisor',
                output: { type: 'error-text', value: UNSETTLED_CALL },
              },
            ],
          },
          origin: originOf(3),
        },
      ]),
      question: 'is this right?',
      keepReasoning: false,
    })

    expect(request.messages.map((entry) => entry.message.role)).toEqual(['user', 'user'])
  })

  it('drops an assistant message left empty', () => {
    const request = advisorRequestOf({
      assembled: assembledOf([
        user(1, 'do the work'),
        assistant(2, [{ type: 'tool-call', toolCallId: 'c2', toolName: 'advisor', input: {} }]),
        user(3, 'and then'),
      ]),
      question: 'is this right?',
      keepReasoning: false,
    })

    expect(request.messages.map((entry) => entry.message.role)).toEqual(['user', 'user', 'user'])
  })

  it('drops reasoning unless the advisor is the same model', () => {
    const assembled = assembledOf([
      user(1, 'do the work'),
      assistant(2, [
        { type: 'reasoning', text: 'signed thoughts' },
        { type: 'text', text: 'working' },
      ]),
    ])

    const without = advisorRequestOf({ assembled, question: 'well?', keepReasoning: false })
    const kept = advisorRequestOf({ assembled, question: 'well?', keepReasoning: true })

    expect(without.messages[1]?.message).toEqual({
      role: 'assistant',
      content: [{ type: 'text', text: 'working' }],
    })
    expect(kept.messages[1]).toEqual(assembled.messages[1])
  })

  it('leaves the assembled request it was given untouched', () => {
    const assembled = assembledOf([
      user(1, 'do the work'),
      assistant(2, [{ type: 'reasoning', text: 'signed thoughts' }]),
    ])
    const before = structuredClone(assembled)

    advisorRequestOf({ assembled, question: 'well?', keepReasoning: false })

    expect(assembled).toEqual(before)
  })
})
