import { expect, it } from 'bun:test'
import { mcpTaskRing } from '../../../agent'
import { setupSessionsService as setup } from './sessions.service.fixture'

it('rings the poller as soon as the operator stops a task', async () => {
  const { plane, service, store } = setup()
  const created = await service.create({ userId: 'user-a', projectId: 'proj-a' })
  const session = await plane.readSession({ sessionId: created.sessionId })
  if (session === undefined) throw new Error('the session was not created')
  const started = await plane.startMcpTask({
    sessionId: created.sessionId,
    threadId: session.mainThreadId,
    toolCallId: 'call-1',
    server: 'docs',
    serverUrl: 'https://docs.example.com/mcp',
    tool: 'index',
    serverTaskId: 'server-task-1',
    discover: { resultType: 'complete' },
    pollIntervalMs: 2_000,
  })

  let rings = 0
  const off = mcpTaskRing.on(() => {
    rings += 1
  })
  try {
    expect(
      await service.stopMcpTask({
        userId: 'user-a',
        sessionId: created.sessionId,
        taskId: started.task.id,
      }),
    ).toEqual({ stopped: true })
    expect(rings).toBe(1)
    expect(await plane.listMcpTasks({ sessionId: created.sessionId })).toEqual([])
    const claimed = await plane.claimMcpTasks({ owner: 'poller', leaseMs: 60_000, limit: 10 })
    expect(claimed.map((row) => row.cancelPending)).toEqual([true])

    store.markHostPresent(9001)
    expect(
      await service.stopMcpTask({
        userId: 'user-a',
        sessionId: created.sessionId,
        taskId: started.task.id,
      }),
    ).toEqual({ stopped: false })
    expect(rings).toBe(1)
  } finally {
    off()
  }
})

it('is not reachable by a non-owner', async () => {
  const { plane, service } = setup()
  const created = await service.create({ userId: 'user-a', projectId: 'proj-a' })
  const session = await plane.readSession({ sessionId: created.sessionId })
  if (session === undefined) throw new Error('the session was not created')
  const started = await plane.startMcpTask({
    sessionId: created.sessionId,
    threadId: session.mainThreadId,
    toolCallId: 'call-1',
    server: 'docs',
    serverUrl: 'https://docs.example.com/mcp',
    tool: 'index',
    serverTaskId: 'server-task-1',
    discover: { resultType: 'complete' },
    pollIntervalMs: 2_000,
  })

  await expect(
    service.stopMcpTask({
      userId: 'user-b',
      sessionId: created.sessionId,
      taskId: started.task.id,
    }),
  ).rejects.toThrow('session not found')
  expect(await plane.listMcpTasks({ sessionId: created.sessionId })).toHaveLength(1)
})
