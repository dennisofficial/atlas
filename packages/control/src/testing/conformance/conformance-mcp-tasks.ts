import { beforeEach, describe, expect, it } from 'bun:test'
import { EMcpTaskEndReason, EMcpTaskOutcome, EMcpTaskStatus } from '@dltech/atlas-core'

import { ControlPlane } from '../../control-plane'
import type { ConformanceParams } from './conformance'
import { createSessionParams, SESSION, T0 } from './support'

const THREAD = `t-${SESSION}`
const SERVER_URL = 'https://docs.example.com/mcp'

const after = (offsetMs: number): string => new Date(Date.parse(T0) + offsetMs).toISOString()

export function describeControlPlaneMcpTasks(params: ConformanceParams): void {
  describe(`ControlPlane MCP tasks (${params.name})`, () => {
    let plane: ControlPlane
    let now = T0
    const setNow = (iso: string) => (now = iso)

    beforeEach(async () => {
      await params.reset()
      now = T0
      plane = new ControlPlane({ store: params.makeStore(), clock: () => now })
      await plane.createSession(createSessionParams({ sessionId: SESSION, mainThreadId: THREAD }))
    })

    const start = async (args: { serverTaskId?: string; server?: string } = {}) =>
      await plane.startMcpTask({
        sessionId: SESSION,
        threadId: THREAD,
        toolCallId: 'call-1',
        server: args.server ?? 'docs',
        serverUrl: SERVER_URL,
        tool: 'search',
        serverTaskId: args.serverTaskId ?? 'task-1',
        discover: { resultType: 'complete' },
        pollIntervalMs: 2_000,
      })

    const endedPayloads = async (): Promise<Record<string, unknown>[]> =>
      (await plane.readInbox({ sessionId: SESSION, afterId: 0, limit: 100 })).flatMap((entry) => {
        if (entry.kind !== 'event') return []
        const parsed: unknown = JSON.parse(entry.payload)
        if (typeof parsed !== 'object' || parsed === null) return []
        const event = (parsed as { event?: { type?: string } & Record<string, unknown> }).event
        return event?.type === 'mcp-task-ended' ? [event] : []
      })

    const endedEvents = async (): Promise<number> => (await endedPayloads()).length

    it('opens one row for the first call, and reuses it for the same task', async () => {
      const first = await start()
      const second = await start()

      expect(first.existed).toBe(false)
      expect(second.existed).toBe(true)
      expect(second.task.id).toBe(first.task.id)
      expect(await plane.listMcpTasks({ sessionId: SESSION })).toEqual([
        {
          id: first.task.id,
          threadId: THREAD,
          toolCallId: 'call-1',
          server: 'docs',
          tool: 'search',
          status: EMcpTaskStatus.Working,
          startedAt: T0,
        },
      ])
    })

    it('hands a due task to one owner at a time, and frees it when the lease ends', async () => {
      const { task } = await start()

      const claimed = await plane.claimMcpTasks({ owner: 'a', leaseMs: 60_000, limit: 10 })
      expect(claimed.map((row) => row.id)).toEqual([task.id])
      expect(claimed[0]?.leaseOwner).toBe('a')

      expect(await plane.claimMcpTasks({ owner: 'b', leaseMs: 60_000, limit: 10 })).toEqual([])

      setNow(after(61_000))
      const reclaimed = await plane.claimMcpTasks({ owner: 'b', leaseMs: 60_000, limit: 10 })
      expect(reclaimed.map((row) => row.leaseOwner)).toEqual(['b'])
    })

    it('lets only the lease owner write the poll outcome', async () => {
      const { task } = await start()
      await plane.claimMcpTasks({ owner: 'a', leaseMs: 60_000, limit: 10 })

      expect(
        await plane.updateMcpTask({
          id: task.id,
          leaseOwner: 'b',
          status: EMcpTaskStatus.Working,
          nextPollAt: after(30_000),
        }),
      ).toBe(false)
      expect(
        await plane.finishMcpTask({
          taskId: task.id,
          leaseOwner: 'b',
          outcome: EMcpTaskOutcome.Completed,
          text: 'done',
        }),
      ).toBe(false)
      expect(await endedEvents()).toBe(0)
    })

    it('ends the row and wakes the thread once with the result', async () => {
      const { task } = await start()
      await plane.claimMcpTasks({ owner: 'a', leaseMs: 60_000, limit: 10 })

      expect(
        await plane.finishMcpTask({
          taskId: task.id,
          leaseOwner: 'a',
          outcome: EMcpTaskOutcome.Completed,
          text: 'the index holds 9 pages',
        }),
      ).toBe(true)
      expect(await endedEvents()).toBe(1)
      expect(await plane.listMcpTasks({ sessionId: SESSION })).toEqual([])
      expect(
        await plane.finishMcpTask({
          taskId: task.id,
          leaseOwner: 'a',
          outcome: EMcpTaskOutcome.Completed,
          text: 'again',
        }),
      ).toBe(false)
      expect(await endedEvents()).toBe(1)
    })

    it('stops a task at once, tells the thread, and leaves the cancel for the poller', async () => {
      const { task } = await start()

      expect(await plane.stopMcpTask({ sessionId: SESSION, taskId: task.id })).toEqual({
        stopped: true,
      })
      expect(await plane.stopMcpTask({ sessionId: SESSION, taskId: task.id })).toEqual({
        stopped: false,
      })
      expect(await endedEvents()).toBe(1)
      expect(await plane.listMcpTasks({ sessionId: SESSION })).toEqual([])

      const claimed = await plane.claimMcpTasks({ owner: 'a', leaseMs: 60_000, limit: 10 })
      expect(claimed.map((row) => row.cancelPending)).toEqual([true])
      expect(
        await plane.updateMcpTask({ id: task.id, leaseOwner: 'a', cancelPending: false }),
      ).toBe(true)
      expect(await plane.claimMcpTasks({ owner: 'b', leaseMs: 60_000, limit: 10 })).toEqual([])
    })

    it('ends open tasks on archive without telling the thread, and still cancels at the server', async () => {
      const { task } = await start()

      const archivedAt = after(1_000)
      await plane.setSessionArchived({ sessionId: SESSION, archivedAt })

      expect(await endedEvents()).toBe(0)
      expect(await plane.listMcpTasks({ sessionId: SESSION })).toEqual([])
      expect(task.endedAt).toBeNull()
      const claimed = await plane.claimMcpTasks({ owner: 'a', leaseMs: 60_000, limit: 10 })
      expect(claimed.map((row) => ({ id: row.id, cancelPending: row.cancelPending }))).toEqual([
        { id: task.id, cancelPending: true },
      ])
    })

    it('does not follow a task that is recorded after the archive, and still cancels it', async () => {
      await plane.setSessionArchived({ sessionId: SESSION, archivedAt: after(1_000) })
      const { task } = await start()

      expect(await plane.listMcpTasks({ sessionId: SESSION })).toEqual([])
      expect(await endedEvents()).toBe(0)
      const claimed = await plane.claimMcpTasks({ owner: 'a', leaseMs: 60_000, limit: 10 })
      expect(claimed.map((row) => ({ id: row.id, cancelPending: row.cancelPending }))).toEqual([
        { id: task.id, cancelPending: true },
      ])
      expect(claimed[0]?.endedAt).not.toBeNull()
    })

    it('keeps a cancel that is not due yet, and gives it up ten minutes after the task ended', async () => {
      const { task } = await start()
      await plane.stopMcpTask({ sessionId: SESSION, taskId: task.id })
      await plane.claimMcpTasks({ owner: 'a', leaseMs: 60_000, limit: 10 })
      await plane.updateMcpTask({
        id: task.id,
        leaseOwner: 'a',
        nextPollAt: after(30_000),
        releaseLease: true,
      })

      expect(await plane.claimMcpTasks({ owner: 'b', leaseMs: 60_000, limit: 10 })).toEqual([])

      setNow(after(10 * 60_000 + 1))
      expect(await plane.claimMcpTasks({ owner: 'b', leaseMs: 60_000, limit: 10 })).toEqual([])
      expect(await plane.nextMcpTaskPollAt()).toBeUndefined()
    })

    it('treats the same task id on two servers as two tasks', async () => {
      const first = await start()
      const second = await start({ server: 'other' })

      expect(second.existed).toBe(false)
      expect(second.task.id).not.toBe(first.task.id)
      expect(await plane.listMcpTasks({ sessionId: SESSION })).toHaveLength(2)
    })

    it('opens one row when two calls report the same task at once', async () => {
      const [left, right] = await Promise.all([start(), start()])

      expect([left.existed, right.existed].sort()).toEqual([false, true])
      expect(await plane.listMcpTasks({ sessionId: SESSION })).toHaveLength(1)
    })

    it('tells the thread the server text and the reason, and none of its own words', async () => {
      const { task } = await start()
      await plane.claimMcpTasks({ owner: 'a', leaseMs: 60_000, limit: 10 })
      await plane.finishMcpTask({
        taskId: task.id,
        leaseOwner: 'a',
        outcome: EMcpTaskOutcome.Failed,
        reason: EMcpTaskEndReason.InputRequired,
        text: 'may I delete the index?',
      })
      expect(await endedPayloads()).toEqual([
        {
          type: 'mcp-task-ended',
          server: 'docs',
          tool: 'search',
          taskId: 'task-1',
          toolCallId: 'call-1',
          startedAt: T0,
          outcome: EMcpTaskOutcome.Failed,
          reason: EMcpTaskEndReason.InputRequired,
          text: 'may I delete the index?',
        },
      ])
    })

    it('leaves the operator stop without server words', async () => {
      const { task } = await start()
      await plane.stopMcpTask({ sessionId: SESSION, taskId: task.id })

      expect(await endedPayloads()).toEqual([
        {
          type: 'mcp-task-ended',
          server: 'docs',
          tool: 'search',
          taskId: 'task-1',
          toolCallId: 'call-1',
          startedAt: T0,
          outcome: EMcpTaskOutcome.Stopped,
          text: '',
        },
      ])
    })

    it('tells the poller when the next check is due, and nothing when the fleet is idle', async () => {
      expect(await plane.nextMcpTaskPollAt()).toBeUndefined()
      await start()
      expect(await plane.nextMcpTaskPollAt()).toBe(T0)
      await plane.claimMcpTasks({ owner: 'a', leaseMs: 60_000, limit: 10 })
      expect(await plane.nextMcpTaskPollAt()).toBeUndefined()
    })

    it('names the earliest upcoming check, not only the ones already due', async () => {
      const { task } = await start()
      await plane.claimMcpTasks({ owner: 'a', leaseMs: 60_000, limit: 10 })
      await plane.updateMcpTask({
        id: task.id,
        leaseOwner: 'a',
        nextPollAt: after(9_000),
        releaseLease: true,
      })

      expect(await plane.nextMcpTaskPollAt()).toBe(after(9_000))
    })

    it('releases the leases of an instance that stops claiming', async () => {
      await start()
      await plane.claimMcpTasks({ owner: 'a', leaseMs: 60_000, limit: 10 })

      await plane.releaseMcpTasks({ owner: 'a' })

      expect(await plane.claimMcpTasks({ owner: 'b', leaseMs: 60_000, limit: 10 })).toHaveLength(1)
    })

    it('reads the server URL and never the token from the row', async () => {
      const { task } = await start()
      expect(task.serverUrl).toBe(SERVER_URL)
      expect(Object.keys(task)).not.toContain('token')
      expect(task.discover).toEqual({ resultType: 'complete' })
    })

    it('keeps the operator stop of one session away from another session', async () => {
      const { task } = await start()
      await plane.createSession(
        createSessionParams({ sessionId: 'other', mainThreadId: 'other-thread' }),
      )
      expect(await plane.stopMcpTask({ sessionId: 'other', taskId: task.id })).toEqual({
        stopped: false,
      })
      expect(await plane.listMcpTasks({ sessionId: SESSION })).toHaveLength(1)
    })
  })
}
