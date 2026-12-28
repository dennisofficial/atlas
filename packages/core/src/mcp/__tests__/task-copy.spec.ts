import { describe, expect, it } from 'bun:test'

import { mcpTaskServerTextOf } from '../task-copy'
import { EMcpTaskStatus, type McpTaskAnswer } from '../task'

const answerOf = (patch: Partial<McpTaskAnswer>): McpTaskAnswer => ({
  taskId: 'task-1',
  status: EMcpTaskStatus.Completed,
  ...patch,
})

describe('the text of an MCP task ending that the server supplied', () => {
  it('carries the result of a completed task', () => {
    expect(
      mcpTaskServerTextOf({
        answer: answerOf({ result: { content: [] } }),
        resultText: 'the index holds 9 pages',
      }),
    ).toBe('the index holds 9 pages')
  })

  it('carries the result of a completed task whose result is an error', () => {
    expect(
      mcpTaskServerTextOf({
        answer: answerOf({ result: { isError: true } }),
        resultText: 'permission denied',
      }),
    ).toBe('permission denied')
  })

  it("carries the server's message for a failed task", () => {
    expect(
      mcpTaskServerTextOf({
        answer: answerOf({
          status: EMcpTaskStatus.Failed,
          error: { message: 'the index is corrupt' },
        }),
      }),
    ).toBe('the index is corrupt')
  })

  it('carries the reason a cancelled task gave', () => {
    expect(
      mcpTaskServerTextOf({
        answer: answerOf({ status: EMcpTaskStatus.Cancelled, statusMessage: 'superseded' }),
      }),
    ).toBe('superseded')
  })

  it('carries the question Atlas could not answer', () => {
    expect(
      mcpTaskServerTextOf({
        answer: answerOf({
          status: EMcpTaskStatus.InputRequired,
          inputRequests: { consent: 'may I delete the index?' },
        }),
      }),
    ).toBe('{"consent":"may I delete the index?"}')
  })

  it('carries no words when the server gave none', () => {
    expect(mcpTaskServerTextOf({ answer: undefined })).toBe('')
    expect(mcpTaskServerTextOf({ answer: answerOf({ status: EMcpTaskStatus.Cancelled }) })).toBe('')
  })
})
