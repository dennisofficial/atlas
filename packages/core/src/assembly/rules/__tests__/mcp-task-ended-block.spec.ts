import { describe, expect, it } from 'bun:test'

import { mcpTaskEndedBlock, mcpTaskEndedContent } from '../mcp-task-ended-block'
import type { EventOfType } from '../../../events/envelope'
import { EMcpTaskOutcome } from '../../../mcp/task'
import { log } from '../../__tests__/log-fixture'

const endedOf = (
  patch: Partial<EventOfType<'mcp-task-ended'>> = {},
): EventOfType<'mcp-task-ended'> => {
  const [event] = log([
    {
      type: 'mcp-task-ended',
      server: 'docs',
      tool: 'search',
      taskId: 'task-1',
      toolCallId: 'call-1',
      startedAt: '2026-01-01T00:00:00.000Z',
      outcome: EMcpTaskOutcome.Completed,
      text: 'the index holds 9 pages',
      ...patch,
    },
  ])
  if (event === undefined || event.type !== 'mcp-task-ended') {
    throw new Error('the fixture stamped no task ending')
  }
  return event
}

describe('handing an ended MCP task to the model', () => {
  it('names the server, the tool and how long the task ran', () => {
    expect(mcpTaskEndedContent(endedOf())).toBe(
      "The 'docs' MCP task for 'search' completed after 0s. Its result follows.",
    )
  })

  it('says the operator stopped the task when it was stopped', () => {
    expect(mcpTaskEndedContent(endedOf({ outcome: EMcpTaskOutcome.Stopped }))).toContain(
      'was stopped by the operator',
    )
  })

  it('renders the result inside its own untrusted envelope', () => {
    expect(mcpTaskEndedBlock(endedOf())).toBe(
      [
        '<system-notice kind="mcp-task-ended">',
        "The 'docs' MCP task for 'search' completed after 0s. Its result follows.",
        '</system-notice>',
        '',
        '<system-untrusted source="mcp:docs">',
        'the index holds 9 pages',
        '</system-untrusted>',
      ].join('\n'),
    )
  })

  it('says so when the ending carried no result', () => {
    expect(mcpTaskEndedBlock(endedOf({ text: '  ' }))).toContain(
      'The server sent no result with it.',
    )
  })
})
