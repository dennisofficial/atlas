import { EMcpTaskEndReason, EMcpTaskOutcome, EMcpTaskStatus } from '@dltech/atlas-core'
import { beforeEach, describe, expect, it } from 'bun:test'

import { checkMcpTask, type McpTaskCheckDeps } from '../check'
import { NOW, harnessOf, rowOf, stubFetch } from './check-harness'

describe('one check of a claimed MCP task', () => {
  let fetched: ReturnType<typeof stubFetch> | undefined

  beforeEach(() => {
    fetched?.restore()
    fetched = undefined
  })

  it('ends a completed task with the result as the text the thread reads', async () => {
    fetched = stubFetch(() => ({
      status: 'completed',
      result: { resultType: 'complete', content: [{ type: 'text', text: 'timed completion' }] },
    }))
    try {
      const harness = harnessOf()
      await checkMcpTask({ task: rowOf(), owner: 'owner-1', deps: harness.deps })

      expect(harness.finished).toHaveLength(1)
      expect(harness.finished[0]).toMatchObject({
        taskId: 'task-row-1',
        leaseOwner: 'owner-1',
        outcome: EMcpTaskOutcome.Completed,
        reason: EMcpTaskEndReason.Answered,
        text: 'timed completion',
      })
      expect(harness.updates).toEqual([])
    } finally {
      fetched.restore()
    }
  })

  it('ends a completed task whose result carries isError as failed', async () => {
    fetched = stubFetch(() => ({
      status: 'completed',
      result: {
        resultType: 'complete',
        isError: true,
        content: [{ type: 'text', text: 'the index is corrupt' }],
      },
    }))
    try {
      const harness = harnessOf()
      await checkMcpTask({ task: rowOf(), owner: 'owner-1', deps: harness.deps })

      expect(harness.finished[0]).toMatchObject({
        outcome: EMcpTaskOutcome.Failed,
        reason: EMcpTaskEndReason.Answered,
        text: 'the index is corrupt',
      })
    } finally {
      fetched.restore()
    }
  })

  it('keeps a working task open, announces only a changed message, and honours the server cadence', async () => {
    fetched = stubFetch(() => ({
      status: 'working',
      statusMessage: 'indexing page 3',
      pollIntervalMs: 5_000,
    }))
    try {
      const harness = harnessOf()
      await checkMcpTask({ task: rowOf(), owner: 'owner-1', deps: harness.deps })
      await checkMcpTask({
        task: rowOf({ statusMessage: 'indexing page 3' }),
        owner: 'owner-1',
        deps: harness.deps,
      })

      expect(harness.announced).toEqual(['session-1'])
      expect(harness.updates[0]).toMatchObject({
        status: EMcpTaskStatus.Working,
        statusMessage: 'indexing page 3',
        pollIntervalMs: 5_000,
        nextPollAt: new Date(NOW + 5_000).toISOString(),
        unknownSince: null,
        releaseLease: true,
      })
      expect(harness.finished).toEqual([])
    } finally {
      fetched.restore()
    }
  })

  it('backs off and remembers the first unknown answer, then gives up after the grace', async () => {
    fetched = stubFetch(() => ({ error: -32602 }))
    try {
      const harness = harnessOf()
      await checkMcpTask({ task: rowOf(), owner: 'owner-1', deps: harness.deps })

      expect(harness.updates[0]).toMatchObject({
        statusMessage: 'The server does not know this task yet',
        nextPollAt: new Date(NOW + 30_000).toISOString(),
        unknownSince: new Date(NOW).toISOString(),
      })

      await checkMcpTask({
        task: rowOf({ unknownSince: new Date(NOW - 6 * 60_000).toISOString() }),
        owner: 'owner-1',
        deps: harness.deps,
      })
      expect(harness.finished[0]).toMatchObject({
        outcome: EMcpTaskOutcome.Unknown,
        reason: EMcpTaskEndReason.Unknown,
        text: '',
      })
    } finally {
      fetched.restore()
    }
  })

  it('ends a task whose server was removed without asking it anything', async () => {
    fetched = stubFetch(() => ({ status: 'working' }))
    try {
      const harness = harnessOf()
      const deps: McpTaskCheckDeps = {
        ...harness.deps,
        config: { read: async () => ({ rows: [], rejections: [] }) },
      }
      await checkMcpTask({ task: rowOf(), owner: 'owner-1', deps })

      expect(fetched.requests).toEqual([])
      expect(harness.finished[0]).toMatchObject({
        outcome: EMcpTaskOutcome.Unknown,
        reason: EMcpTaskEndReason.ServerGone,
      })
    } finally {
      fetched.restore()
    }
  })

  it('ends a task open for seven days while the server still fails', async () => {
    const original = globalThis.fetch
    const dropped = async (): Promise<never> => {
      throw new Error('the connection dropped')
    }
    globalThis.fetch = dropped as unknown as typeof globalThis.fetch
    try {
      const harness = harnessOf()
      await checkMcpTask({
        task: rowOf({ startedAt: new Date(NOW - 8 * 24 * 60 * 60_000).toISOString() }),
        owner: 'owner-1',
        deps: harness.deps,
      })

      expect(harness.finished[0]).toMatchObject({
        outcome: EMcpTaskOutcome.Unknown,
        reason: EMcpTaskEndReason.Expired,
      })
    } finally {
      globalThis.fetch = original
    }
  })

  it('starts the unknown-task grace again after an outage', async () => {
    const original = globalThis.fetch
    const dropped = async (): Promise<never> => {
      throw new Error('the connection dropped')
    }
    globalThis.fetch = dropped as unknown as typeof globalThis.fetch
    try {
      const harness = harnessOf()
      await checkMcpTask({
        task: rowOf({ unknownSince: new Date(NOW - 4 * 60_000).toISOString() }),
        owner: 'owner-1',
        deps: harness.deps,
      })

      expect(harness.updates[0]?.statusMessage).toBe("Can't reach the server")
      expect(harness.updates[0]?.unknownSince).toBeNull()
    } finally {
      globalThis.fetch = original
    }
  })

  it('clears the unknown-task grace once the server answers again', async () => {
    fetched = stubFetch(() => ({ status: 'working' }))
    try {
      const harness = harnessOf()
      await checkMcpTask({
        task: rowOf({ unknownSince: new Date(NOW - 4 * 60_000).toISOString() }),
        owner: 'owner-1',
        deps: harness.deps,
      })

      expect(harness.updates[0]).toMatchObject({
        unknownSince: null,
        status: EMcpTaskStatus.Working,
      })
      expect(harness.finished).toEqual([])
    } finally {
      fetched.restore()
    }
  })
})
