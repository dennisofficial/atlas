import { describe, expect, it } from 'bun:test'

import { mcpTaskEndedBlock, mcpTaskEndedContent } from '../mcp-task-ended-block'
import type { EventOfType } from '../../../events/envelope'
import { EMcpTaskEndReason, EMcpTaskOutcome } from '../../../mcp/task'
import { log } from '../../__tests__/log-fixture'

export const endedOf = (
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
      reason: EMcpTaskEndReason.Answered,
      text: 'the index holds 9 pages',
      ...patch,
    },
  ])
  if (event === undefined || event.type !== 'mcp-task-ended') {
    throw new Error('the fixture stamped no task ending')
  }
  return event
}

const untrustedBodyOf = (block: string): string | undefined => {
  const match = /<system-untrusted source="[^"]*">\n?([\s\S]*?)\n?<\/system-untrusted>/.exec(block)
  return match?.[1]
}

describe('handing an ended MCP task to the model', () => {
  it('names the server, the tool, the outcome and how long the task ran', () => {
    expect(mcpTaskEndedContent(endedOf())).toBe(
      "The 'docs' MCP task for 'search' completed after 0s. Its result follows.",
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

  it('says so and sends no envelope when the ending carried no result', () => {
    const block = mcpTaskEndedBlock(endedOf({ text: '  ' }))

    expect(block).toContain('The server sent no result with it.')
    expect(block).not.toContain('system-untrusted')
    expect(block).not.toContain('Its result follows')
  })

  it("keeps Atlas's own words out of the envelope when the operator stopped the task", () => {
    const block = mcpTaskEndedBlock(
      endedOf({ outcome: EMcpTaskOutcome.Stopped, reason: undefined, text: '' }),
    )

    expect(block).not.toContain('system-untrusted')
    expect(mcpTaskEndedContent(endedOf({ outcome: EMcpTaskOutcome.Stopped }))).toContain(
      'was stopped by the operator',
    )
    expect(mcpTaskEndedContent(endedOf({ outcome: EMcpTaskOutcome.Stopped }))).toContain(
      'Nothing is wrong',
    )
  })

  it('keeps the advice for an unknown outcome in the notice, never in the envelope', () => {
    const block = mcpTaskEndedBlock(
      endedOf({ outcome: EMcpTaskOutcome.Unknown, reason: EMcpTaskEndReason.Unknown, text: '' }),
    )

    expect(block).not.toContain('system-untrusted')
    expect(block).toContain(
      "The 'docs' MCP task for 'search' is no longer known to the server, so Atlas stopped following it. Atlas can no longer tell what this task did",
    )
  })

  it('says why the outcome is unknown when the server is gone', () => {
    const block = mcpTaskEndedBlock(
      endedOf({
        outcome: EMcpTaskOutcome.Unknown,
        reason: EMcpTaskEndReason.ServerGone,
        text: '',
      }),
    )

    expect(block).toContain('was removed, turned off or moved to another URL')
    expect(block).not.toContain('system-untrusted')
  })

  it('says the task was open for seven days when it expired', () => {
    expect(
      mcpTaskEndedContent(
        endedOf({ outcome: EMcpTaskOutcome.Unknown, reason: EMcpTaskEndReason.Expired }),
      ),
    ).toContain('7 days')
  })

  it("puts the server's question in the envelope and Atlas's answer advice in the notice", () => {
    const block = mcpTaskEndedBlock(
      endedOf({
        outcome: EMcpTaskOutcome.Failed,
        reason: EMcpTaskEndReason.InputRequired,
        text: '{"consent":"may I delete the index?"}',
      }),
    )
    const notice = block.slice(0, block.indexOf('<system-untrusted'))

    expect(notice).toContain('needs an answer Atlas cannot give')
    expect(notice).toContain('Atlas asked the server to cancel it')
    expect(untrustedBodyOf(block)).toBe('{"consent":"may I delete the index?"}')
  })

  it("puts the server's failure message in the envelope", () => {
    const block = mcpTaskEndedBlock(
      endedOf({ outcome: EMcpTaskOutcome.Failed, text: 'the index is corrupt' }),
    )

    expect(untrustedBodyOf(block)).toBe('the index is corrupt')
    expect(mcpTaskEndedContent(endedOf({ outcome: EMcpTaskOutcome.Failed }))).toContain('failed')
  })

  it("puts the server's cancellation reason in the envelope", () => {
    const block = mcpTaskEndedBlock(
      endedOf({ outcome: EMcpTaskOutcome.Cancelled, text: 'superseded' }),
    )

    expect(untrustedBodyOf(block)).toBe('superseded')
    expect(mcpTaskEndedContent(endedOf({ outcome: EMcpTaskOutcome.Cancelled }))).toContain(
      'was cancelled by the server',
    )
  })
})
