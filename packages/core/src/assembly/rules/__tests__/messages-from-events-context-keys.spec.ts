import { describe, expect, it } from 'bun:test'

import type { EventDraft } from '../../../events/body'
import { toCallId } from '../../../events/ids'
import type { Assembled } from '../../assembled'
import { contextFor, log } from '../../__tests__/log-fixture'
import { messagesFromEvents } from '../messages-from-events'
import { EARLIER_NO_LONGER_APPLIES_LINE, REPLACES_EARLIER_LINE } from '../context-loaded-block'

const empty: Assembled = { system: [], messages: [] }

const callA = {
  type: 'tool-called' as const,
  callId: toCallId('call-a'),
  name: 'write',
  ordinal: 1,
}

const resultA = {
  type: 'tool-result' as const,
  callId: toCallId('call-a'),
  name: 'write',
  output: {},
}

const callB = {
  type: 'tool-called' as const,
  callId: toCallId('call-b'),
  name: 'write',
  ordinal: 2,
}

const resultB = {
  type: 'tool-result' as const,
  callId: toCallId('call-b'),
  name: 'write',
  output: {},
}

const findingOn = (args: { call: string; content: string; slot?: string }): EventDraft => ({
  type: 'context-loaded',
  slot: args.slot ?? 'review',
  key: args.call,
  content: args.content,
})

const steps = (count: number): EventDraft[] =>
  Array.from({ length: count }, (_unused, index) => [
    { type: 'assistant-said' as const, parts: [{ type: 'text' as const, text: `step ${index}` }] },
    { type: 'user-said' as const, text: `carry on ${index}` },
  ]).flat()

const projected = (drafts: readonly EventDraft[]): string =>
  messagesFromEvents()(empty, contextFor({ events: log(drafts) }))
    .messages.map((entry) => JSON.stringify(entry.message.content))
    .join('\n')

describe('context keyed to the call it belongs to', () => {
  it('keeps a finding that the log recorded many steps ago', () => {
    const text = projected([
      callA,
      resultA,
      findingOn({ call: 'call-a', content: 'finding A' }),
      ...steps(4),
    ])

    expect(text).toContain('finding A')
  })

  it('keeps a finding for each call rather than letting one replace the other', () => {
    const text = projected([
      callA,
      resultA,
      findingOn({ call: 'call-a', content: 'finding A' }),
      ...steps(3),
      callB,
      resultB,
      findingOn({ call: 'call-b', content: 'finding B' }),
      ...steps(3),
    ])

    expect(text).toContain('finding A')
    expect(text).toContain('finding B')
  })

  it('keeps the earlier context in place and appends the later one as its replacement', () => {
    const text = projected([
      findingOn({ call: 'call-a', content: 'first finding' }),
      ...steps(3),
      findingOn({ call: 'call-a', content: 'second finding' }),
    ])

    expect(text.indexOf('first finding')).toBeGreaterThanOrEqual(0)
    expect(text.indexOf('second finding')).toBeGreaterThan(text.indexOf('first finding'))
    expect(text.split('\n').at(-1)).toContain(REPLACES_EARLIER_LINE)
  })

  it('projects only the later context when no model step came between the two', () => {
    const text = projected([
      findingOn({ call: 'call-a', content: 'first finding' }),
      { type: 'user-said' as const, text: 'go' },
      findingOn({ call: 'call-a', content: 'second finding' }),
    ])

    expect(text).toContain('second finding')
    expect(text).not.toContain('first finding')
    expect(text).not.toContain(REPLACES_EARLIER_LINE)
  })
})

describe('context that a later event emptied', () => {
  it('sends nothing for the slot once its current content is blank', () => {
    const text = projected([
      findingOn({ call: 'src/a.ts', content: 'a finding' }),
      { type: 'user-said' as const, text: 'go' },
      findingOn({ call: 'src/a.ts', content: '' }),
    ])

    expect(text).not.toContain('a finding')
    expect(text).not.toContain('source=\\"review\\"')
  })

  it('says the earlier block no longer applies once the model has seen it', () => {
    const text = projected([
      findingOn({ call: 'src/a.ts', content: 'a finding' }),
      ...steps(1),
      findingOn({ call: 'src/a.ts', content: '' }),
    ])

    expect(text).toContain('a finding')
    expect(text.split('\n').at(-1)).toContain(EARLIER_NO_LONGER_APPLIES_LINE)
  })
})
