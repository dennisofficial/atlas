import { describe, expect, it } from 'bun:test'

import { toCallId } from '../../../events/ids'
import type { Assembled } from '../../assembled'
import { contextFor, log } from '../../__tests__/log-fixture'
import { messagesFromEvents } from '../messages-from-events'

const empty: Assembled = { system: [], messages: [] }

const partOf = (events: ReturnType<typeof log>) =>
  messagesFromEvents()(empty, contextFor({ events })).messages[1]?.message.content[0]

const called = {
  type: 'tool-called' as const,
  callId: toCallId('call-1'),
  name: 'tool_search',
  input: { query: 'docs' },
  ordinal: 0,
}

describe('a tool result that discovered tools', () => {
  it('carries the discovered names onto the part the model sees', () => {
    const part = partOf(
      log([
        called,
        {
          type: 'tool-result',
          callId: toCallId('call-1'),
          name: 'tool_search',
          output: 'ok',
          discoveredTools: ['mcp__docs__search'],
        },
      ]),
    )

    expect(part).toMatchObject({ discoveredTools: ['mcp__docs__search'] })
  })

  it('drops the names when the search failed', () => {
    const part = partOf(
      log([
        called,
        {
          type: 'tool-result',
          callId: toCallId('call-1'),
          name: 'tool_search',
          output: undefined,
          discoveredTools: ['mcp__docs__search'],
          error: { message: 'boom' },
        },
      ]),
    )

    expect(part).not.toHaveProperty('discoveredTools')
  })

  it('drops the names when the search was denied', () => {
    const part = partOf(
      log([
        called,
        { type: 'tool-denied', callId: toCallId('call-1'), name: 'tool_search', reason: 'no' },
      ]),
    )

    expect(part).not.toHaveProperty('discoveredTools')
  })
})
