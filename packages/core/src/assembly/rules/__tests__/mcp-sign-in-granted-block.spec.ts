import { describe, expect, it } from 'bun:test'

import { toEventId } from '../../../events/ids'
import type { EventOfType } from '../../../events/envelope'
import { contextFor, log } from '../../__tests__/log-fixture'
import type { Assembled } from '../../assembled'
import { mcpSignInGrantedBlock } from '../mcp-sign-in-granted-block'
import { messagesFromEvents } from '../messages-from-events'

const empty: Assembled = { system: [], messages: [] }

const grantedOf = (server: string): EventOfType<'mcp-sign-in-granted'> => {
  const [event] = log([{ type: 'mcp-sign-in-granted', server }])
  if (event === undefined || event.type !== 'mcp-sign-in-granted') {
    throw new Error('the fixture stamped no sign-in notice')
  }
  return event
}

const BLOCK =
  '<system-notice kind="mcp-sign-in-granted">\nThe operator signed in to the \'docs\' MCP server. Its tools are ready.\n</system-notice>'

describe('handing a completed MCP sign-in to the model', () => {
  it('says the operator signed in and the server tools are ready', () => {
    expect(mcpSignInGrantedBlock(grantedOf('docs'))).toBe(BLOCK)
  })

  it('renders the notice as one user message carrying its origin', () => {
    const events = log([{ type: 'mcp-sign-in-granted', server: 'docs' }])

    const assembled = messagesFromEvents()(empty, contextFor({ events }))

    expect(assembled.messages).toEqual([
      {
        message: { role: 'user', content: [{ type: 'text', text: BLOCK }] },
        origin: { eventId: toEventId('event-1'), seq: 1 },
      },
    ])
  })

  it('names the server the operator signed in to', () => {
    expect(mcpSignInGrantedBlock(grantedOf('posthog'))).toContain("'posthog' MCP server")
  })
})
