import { describe, expect, it } from 'bun:test'

import {
  ANTHROPIC_PROVIDER_ID,
  cacheBreakpoints,
} from '../../assembly/annotators/cache-breakpoints'
import type { Assembled, AssembledMessage } from '../../assembly/assembled'
import type { RuleContext } from '../../assembly/rule'
import { contextFor } from '../../assembly/__tests__/log-fixture'
import { toEventId } from '../../events/ids'
import type { ReasoningPart, TextPart, ToolCallPart } from '../../message/parts'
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

const exchange = (turns: number): AssembledMessage[] =>
  Array.from({ length: turns }, (_unused, index) => [
    said(`turn ${index}`, index * 2 + 1),
    assistant(index * 2 + 2, [{ type: 'text', text: `answer ${index}` }]),
  ]).flat()

const annotated = (assembled: Assembled): Assembled =>
  cacheBreakpoints()(assembled, [], anthropicContext())

const askOf = (assembled: Assembled): Assembled =>
  advisorRequestOf({ assembled, question: 'is this right?', keepReasoning: true })

const serialized = (assembled: Assembled): string => JSON.stringify(assembled)

describe('the cache of an advisor request', () => {
  it('drops every breakpoint the main request carried', () => {
    const main = annotated({ system: [{ text: 'the system prompt' }], messages: exchange(30) })
    expect(serialized(main)).toContain('cacheControl')

    expect(serialized(askOf(main))).not.toContain('cacheControl')
  })

  it('keeps every other provider option and drops what the strip empties', () => {
    const main = annotated({
      system: [{ text: 'first', providerOptions: { openai: { id: 'sys' } } }, { text: 'last' }],
      messages: [
        said('do the work', 1),
        assistant(2, [
          {
            type: 'reasoning',
            text: 'thinking',
            providerOptions: { anthropic: { signature: 'sig' }, openai: { id: '1' } },
          },
          { type: 'text', text: 'done' },
        ]),
      ],
      requestOptions: { anthropic: { cacheControl: { type: 'ephemeral' }, thinking: true } },
    })

    const asked = askOf(main)

    expect(asked.system).toEqual([
      { text: 'first', providerOptions: { openai: { id: 'sys' } } },
      { text: 'last' },
    ])
    expect(asked.messages[1]?.message.content).toEqual([
      {
        type: 'reasoning',
        text: 'thinking',
        providerOptions: { anthropic: { signature: 'sig' }, openai: { id: '1' } },
      },
      { type: 'text', text: 'done' },
    ])
    expect(asked.requestOptions).toEqual({ anthropic: { thinking: true } })
    expect(serialized(asked)).not.toContain('cacheControl')
  })

  it('leaves a request with no breakpoints unchanged', () => {
    const plain: Assembled = { system: [{ text: 'the system prompt' }], messages: exchange(2) }

    expect(askOf(plain).messages.slice(0, -1)).toEqual([...plain.messages])
    expect(askOf(plain).system).toEqual(plain.system)
  })
})
