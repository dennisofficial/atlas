import {
  EMcpTaskEndReason,
  EMcpTaskOutcome,
  EMcpTaskStatus,
  MCP_TASK_POLL_BACKOFF_MS,
} from '@dltech/atlas-core'
import { afterEach, beforeEach, describe, expect, it } from 'bun:test'

import { checkMcpTask } from '../check'
import { NOW, SERVER_URL, harnessOf, rowOf } from './check-harness'
import { mcpTaskStubOf } from './task-server'

const TASK_ID = 'server-task-1'

const RETRY_AT = new Date(NOW + MCP_TASK_POLL_BACKOFF_MS).toISOString()

let server: ReturnType<typeof mcpTaskStubOf>

const stoppedRowOf = () =>
  rowOf({
    serverUrl: server.url,
    serverTaskId: TASK_ID,
    cancelPending: true,
    endedAt: new Date(NOW - 1_000).toISOString(),
    outcome: EMcpTaskOutcome.Cancelled,
  })

beforeEach(() => {
  server = mcpTaskStubOf()
})

afterEach(async () => {
  await server.stop()
})

describe('a check that has to cancel the task on its server', () => {
  it('cancels a stopped task once and drops the pending cancel', async () => {
    const harness = harnessOf({ url: server.url })

    await checkMcpTask({ task: stoppedRowOf(), owner: 'owner-1', deps: harness.deps })

    expect(server.cancels).toEqual([TASK_ID])
    expect(server.gets).toEqual([])
    expect(harness.updates).toEqual([
      {
        id: 'task-row-1',
        leaseOwner: 'owner-1',
        nextPollAt: RETRY_AT,
        cancelPending: false,
        releaseLease: true,
      },
    ])
    expect(harness.finished).toEqual([])
  })

  it('keeps the cancel pending for a later check when the server cannot be reached', async () => {
    const harness = harnessOf({ url: server.url })
    const task = stoppedRowOf()
    await server.stop()

    await checkMcpTask({ task, owner: 'owner-1', deps: harness.deps })

    expect(harness.updates).toEqual([
      { id: 'task-row-1', leaseOwner: 'owner-1', nextPollAt: RETRY_AT, releaseLease: true },
    ])
    expect(harness.finished).toEqual([])
  })

  it('drops the pending cancel without asking a server that left the config', async () => {
    const harness = harnessOf({ url: SERVER_URL })

    await checkMcpTask({ task: stoppedRowOf(), owner: 'owner-1', deps: harness.deps })

    expect(server.cancels).toEqual([])
    expect(harness.updates[0]).toMatchObject({ cancelPending: false, releaseLease: true })
    expect(harness.finished).toEqual([])
  })

  it('cancels a task that waits for input nobody can give, and ends it as failed', async () => {
    server.holds(TASK_ID, async () => ({
      status: EMcpTaskStatus.InputRequired,
      inputRequests: {},
    }))
    const harness = harnessOf({ url: server.url })

    await checkMcpTask({
      task: rowOf({ serverUrl: server.url, serverTaskId: TASK_ID }),
      owner: 'owner-1',
      deps: harness.deps,
    })

    expect(server.cancels).toEqual([TASK_ID])
    expect(harness.finished).toHaveLength(1)
    expect(harness.finished[0]).toMatchObject({
      outcome: EMcpTaskOutcome.Failed,
      reason: EMcpTaskEndReason.InputRequired,
    })
  })
})
