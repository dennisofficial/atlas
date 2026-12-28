import { describe, expect, it } from 'bun:test'

import { mcpTaskEndingTextOf } from '../task-copy'
import { EMcpTaskEndReason, EMcpTaskOutcome, EMcpTaskStatus, type McpTaskAnswer } from '../task'

const answerOf = (patch: Partial<McpTaskAnswer>): McpTaskAnswer => ({
  taskId: 'task-1',
  status: EMcpTaskStatus.Completed,
  ...patch,
})

const textOf = (args: {
  outcome: EMcpTaskOutcome
  reason?: EMcpTaskEndReason | undefined
  answer?: McpTaskAnswer | undefined
  resultText?: string | undefined
  resultFailed?: boolean | undefined
}) =>
  mcpTaskEndingTextOf({
    outcome: args.outcome,
    reason: args.reason,
    server: 'docs',
    answer: args.answer,
    resultText: args.resultText,
    resultFailed: args.resultFailed,
  })

describe('the text of an MCP task ending', () => {
  it('carries the result of a completed task', () => {
    expect(
      textOf({
        outcome: EMcpTaskOutcome.Completed,
        reason: EMcpTaskEndReason.Answered,
        answer: answerOf({ result: 'done' }),
        resultText: 'the index holds 9 pages',
      }),
    ).toBe('the index holds 9 pages')
  })

  it('says the work failed when a completed task carries a tool error', () => {
    expect(
      textOf({
        outcome: EMcpTaskOutcome.Completed,
        reason: EMcpTaskEndReason.Answered,
        answer: answerOf({}),
        resultText: 'permission denied',
        resultFailed: true,
      }),
    ).toBe("The 'docs' MCP server reported that this task failed: permission denied")
  })

  it("carries the server's message for a failed task", () => {
    expect(
      textOf({
        outcome: EMcpTaskOutcome.Failed,
        reason: EMcpTaskEndReason.Answered,
        answer: answerOf({
          status: EMcpTaskStatus.Failed,
          error: { message: 'the index is corrupt' },
        }),
      }),
    ).toBe("The 'docs' MCP server reported that this task failed: the index is corrupt")
  })

  it('names the reason a cancelled task carried', () => {
    expect(
      textOf({
        outcome: EMcpTaskOutcome.Cancelled,
        reason: EMcpTaskEndReason.Answered,
        answer: answerOf({ status: EMcpTaskStatus.Cancelled, statusMessage: 'superseded' }),
      }),
    ).toBe("The 'docs' MCP server cancelled this task: superseded")
  })

  it('includes the question Atlas could not answer', () => {
    expect(
      textOf({
        outcome: EMcpTaskOutcome.Failed,
        reason: EMcpTaskEndReason.InputRequired,
        answer: answerOf({ inputRequests: { consent: 'may I delete the index?' } }),
      }),
    ).toContain('may I delete the index?')
  })

  it('says the operator stopped the task deliberately', () => {
    expect(textOf({ outcome: EMcpTaskOutcome.Stopped })).toContain('operator stopped this MCP task')
  })

  it('tells the agent to find out what happened when the outcome is unknown', () => {
    expect(
      textOf({ outcome: EMcpTaskOutcome.Unknown, reason: EMcpTaskEndReason.Unknown }),
    ).toContain('Find out what it changed')
  })

  it('says why the outcome is unknown when the server is gone', () => {
    expect(
      textOf({ outcome: EMcpTaskOutcome.Unknown, reason: EMcpTaskEndReason.ServerGone }),
    ).toContain('was removed or its URL changed')
  })

  it('says the task was open for seven days when it expired', () => {
    expect(
      textOf({ outcome: EMcpTaskOutcome.Unknown, reason: EMcpTaskEndReason.Expired }),
    ).toContain('7 days')
  })
})
