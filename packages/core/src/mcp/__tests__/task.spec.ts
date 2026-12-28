import { describe, expect, it } from 'bun:test'

import {
  decideMcpTaskCheck,
  mcpTaskExpiryOf,
  EMcpTaskEndReason,
  EMcpTaskOutcome,
  EMcpTaskStatus,
  MCP_TASK_MAX_OPEN_MS,
  MCP_TASK_POLL_BACKOFF_MS,
  MCP_TASK_POLL_DEFAULT_MS,
  MCP_TASK_POLL_MAX_MS,
  MCP_TASK_POLL_MIN_MS,
  MCP_TASK_UNKNOWN_GRACE_MS,
  mcpTaskPollIntervalOf,
  type McpTaskAnswer,
} from '../task'

const STARTED = Date.parse('2026-12-01T10:00:00.000Z')

const answerOf = (patch: Partial<McpTaskAnswer>): McpTaskAnswer => ({
  taskId: 'task-1',
  status: EMcpTaskStatus.Working,
  ...patch,
})

const check = (args: {
  task?: McpTaskAnswer | undefined
  nowMs?: number
  startedAtMs?: number
  unknownSinceMs?: number | null
  server?: 'present' | 'gone'
}) =>
  decideMcpTaskCheck({
    task: args.task,
    nowMs: args.nowMs ?? STARTED + 1_000,
    startedAtMs: args.startedAtMs ?? STARTED,
    unknownSinceMs: args.unknownSinceMs ?? null,
    server: args.server ?? 'present',
  })

describe('mcpTaskPollIntervalOf', () => {
  it.each([
    [undefined, MCP_TASK_POLL_DEFAULT_MS],
    [0, MCP_TASK_POLL_MIN_MS],
    [500, MCP_TASK_POLL_MIN_MS],
    [4_000, 4_000],
    [60_000, MCP_TASK_POLL_MAX_MS],
    [Number.NaN, MCP_TASK_POLL_DEFAULT_MS],
  ])('reads %p as %p ms', (asked, expected) => {
    expect(mcpTaskPollIntervalOf(asked)).toBe(expected)
  })
})

describe('mcpTaskExpiryOf', () => {
  it('ends a task open for seven days and leaves an open one alone', () => {
    expect(
      mcpTaskExpiryOf({ nowMs: STARTED + MCP_TASK_MAX_OPEN_MS, startedAtMs: STARTED }),
    ).toEqual({ kind: 'end', outcome: EMcpTaskOutcome.Unknown, reason: EMcpTaskEndReason.Expired })
    expect(
      mcpTaskExpiryOf({ nowMs: STARTED + MCP_TASK_MAX_OPEN_MS - 1, startedAtMs: STARTED }),
    ).toBeUndefined()
  })
})

describe('deciding what one check of an MCP task means', () => {
  it('waits at the cadence the server asked for', () => {
    expect(
      check({ task: answerOf({ status: EMcpTaskStatus.Working, pollIntervalMs: 5_000 }) }),
    ).toEqual({ kind: 'wait', pollIntervalMs: 5_000, statusMessage: undefined })
  })

  it('shows the status message the server sent while the task runs', () => {
    expect(
      check({
        task: answerOf({ status: EMcpTaskStatus.Working, statusMessage: 'indexing 4 of 9 files' }),
      }),
    ).toEqual({
      kind: 'wait',
      pollIntervalMs: MCP_TASK_POLL_DEFAULT_MS,
      statusMessage: 'indexing 4 of 9 files',
    })
  })

  it.each([
    [EMcpTaskStatus.Completed, EMcpTaskOutcome.Completed],
    [EMcpTaskStatus.Failed, EMcpTaskOutcome.Failed],
    [EMcpTaskStatus.Cancelled, EMcpTaskOutcome.Cancelled],
  ])('ends a %p task as %p', (status, outcome) => {
    expect(check({ task: answerOf({ status }) })).toEqual({
      kind: 'end',
      outcome,
      reason: EMcpTaskEndReason.Answered,
    })
  })

  it('ends an input_required task with no link as failed, because Atlas cannot answer it', () => {
    expect(check({ task: answerOf({ status: EMcpTaskStatus.InputRequired }) })).toEqual({
      kind: 'end',
      outcome: EMcpTaskOutcome.Failed,
      reason: EMcpTaskEndReason.InputRequired,
    })
  })

  it('backs off and keeps waiting while the server does not know the task yet', () => {
    expect(check({ task: undefined, nowMs: STARTED + 60_000 })).toEqual({
      kind: 'wait',
      pollIntervalMs: MCP_TASK_POLL_BACKOFF_MS,
      statusMessage: 'The server does not know this task yet',
    })
  })

  it('gives up as unknown once the server has not known the task for five minutes', () => {
    const now = STARTED + MCP_TASK_UNKNOWN_GRACE_MS
    expect(check({ task: undefined, nowMs: now, unknownSinceMs: STARTED })).toEqual({
      kind: 'end',
      outcome: EMcpTaskOutcome.Unknown,
      reason: EMcpTaskEndReason.Unknown,
    })
  })

  it('keeps the five minutes measured from the first unknown answer', () => {
    expect(
      check({
        task: undefined,
        nowMs: STARTED + MCP_TASK_UNKNOWN_GRACE_MS - 1,
        unknownSinceMs: STARTED,
      }).kind,
    ).toBe('wait')
  })

  it('ends a task open for seven days as unknown, whatever the server says', () => {
    expect(
      check({
        task: answerOf({ status: EMcpTaskStatus.Working }),
        nowMs: STARTED + MCP_TASK_MAX_OPEN_MS,
      }),
    ).toEqual({ kind: 'end', outcome: EMcpTaskOutcome.Unknown, reason: EMcpTaskEndReason.Expired })
  })

  it('ends a completed task whose result carries isError as failed', () => {
    expect(
      check({
        task: answerOf({
          status: EMcpTaskStatus.Completed,
          result: { isError: true, content: [{ type: 'text', text: 'the index is corrupt' }] },
        }),
      }),
    ).toEqual({ kind: 'end', outcome: EMcpTaskOutcome.Failed, reason: EMcpTaskEndReason.Answered })
  })

  it('ends the task as unknown once its server is gone', () => {
    expect(check({ task: answerOf({}), server: 'gone' })).toEqual({
      kind: 'end',
      outcome: EMcpTaskOutcome.Unknown,
      reason: EMcpTaskEndReason.ServerGone,
    })
  })
})
