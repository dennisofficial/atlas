import { describe, expect, it } from 'bun:test'

import type { AssistantPart, EventDraft } from '../../../events/body'
import { toCallId } from '../../../events/ids'
import type { ToolCallPart } from '../../../message/parts'
import type { Assembled } from '../../assembled'
import { contextFor, log } from '../../__tests__/log-fixture'
import { messagesFromEvents } from '../messages-from-events'

const empty: Assembled = { system: [], messages: [] }

const thought = (text: string): AssistantPart => ({
  type: 'reasoning',
  text,
  providerOptions: { anthropic: { signature: `sig-${text}` } },
})

const called = (args: { id: string; ordinal: number; precedingParts?: number }): EventDraft => ({
  type: 'tool-called',
  callId: toCallId(args.id),
  name: 'read',
  input: { path: args.id },
  ordinal: args.ordinal,
  ...(args.precedingParts === undefined ? {} : { precedingParts: args.precedingParts }),
})

const callPart = (id: string): ToolCallPart => ({
  type: 'tool-call',
  toolCallId: id,
  toolName: 'read',
  input: { path: id },
})

const assistantOf = (drafts: readonly EventDraft[]) =>
  messagesFromEvents()(empty, contextFor({ events: log(drafts) })).messages.find(
    (assembled) => assembled.message.role === 'assistant',
  )?.message.content

describe('messagesFromEvents with tool calls interleaved between assistant parts', () => {
  it('puts each call back after the parts the model produced before it', () => {
    const content = assistantOf([
      { type: 'user-said', text: 'audit it' },
      {
        type: 'assistant-said',
        parts: [thought('a'), thought('b'), { type: 'text', text: 'one by one' }, thought('c')],
      },
      called({ id: 'call-1', ordinal: 0, precedingParts: 1 }),
      called({ id: 'call-2', ordinal: 1, precedingParts: 1 }),
      called({ id: 'call-3', ordinal: 2, precedingParts: 2 }),
      called({ id: 'call-4', ordinal: 3, precedingParts: 4 }),
    ])

    expect(content).toEqual([
      thought('a'),
      callPart('call-1'),
      callPart('call-2'),
      thought('b'),
      callPart('call-3'),
      { type: 'text', text: 'one by one' },
      thought('c'),
      callPart('call-4'),
    ])
  })

  it('keeps a call next to the spoken parts before it when a stopped reply drops its reasoning', () => {
    const content = assistantOf([
      {
        type: 'assistant-said',
        parts: [
          thought('a'),
          { type: 'text', text: 'first' },
          thought('b'),
          { type: 'text', text: 'second' },
        ],
        stopped: true,
      },
      called({ id: 'call-1', ordinal: 0, precedingParts: 3 }),
    ])

    expect(content).toEqual([
      { type: 'text', text: 'first' },
      callPart('call-1'),
      { type: 'text', text: 'second' },
    ])
  })

  it('appends calls in order when the event predates the recorded position', () => {
    const content = assistantOf([
      { type: 'assistant-said', parts: [{ type: 'text', text: 'listing' }] },
      called({ id: 'call-1', ordinal: 0 }),
      called({ id: 'call-2', ordinal: 1 }),
    ])

    expect(content).toEqual([
      { type: 'text', text: 'listing' },
      callPart('call-1'),
      callPart('call-2'),
    ])
  })
})
