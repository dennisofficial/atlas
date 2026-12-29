import { EMcpTaskLinkAction, EMcpTaskStatus } from '@dltech/atlas-core'
import { expect, it } from 'bun:test'

import { mcpTaskRing } from '../../../agent'
import { setupSessionsService as setup } from './sessions.service.fixture'

const LINK = { key: 'approval', url: 'https://hosts.example.com/go/abc', message: 'Approve it' }

const waitingOf = async () => {
  const { plane, service, dispatcher } = setup()
  const { sessionId } = await service.create({ userId: 'user-a', projectId: 'proj-a' })
  const session = await plane.readSession({ sessionId })
  if (session === undefined) throw new Error('the session was not created')
  const { task } = await plane.startMcpTask({
    sessionId,
    threadId: session.mainThreadId,
    toolCallId: 'call-1',
    server: 'hosts',
    serverUrl: 'https://hosts.example.com/mcp',
    tool: 'create_node',
    serverTaskId: 'server-task-1',
    discover: { resultType: 'complete' },
    pollIntervalMs: 2_000,
  })
  await plane.claimMcpTasks({ owner: 'poller', leaseMs: 60_000, limit: 10 })
  await plane.updateMcpTask({
    id: task.id,
    leaseOwner: 'poller',
    status: EMcpTaskStatus.InputRequired,
    links: [LINK],
    releaseLease: true,
  })
  return { plane, service, dispatcher, input: { sessionId, taskId: task.id, key: LINK.key } }
}

it('saves the answer of the owner, rings the poller and clears the notification', async () => {
  const { plane, service, dispatcher, input } = await waitingOf()
  let rings = 0
  const off = mcpTaskRing.on(() => {
    rings += 1
  })
  try {
    const accept = { ...input, userId: 'user-a', action: EMcpTaskLinkAction.Accept }
    expect(await service.answerMcpTask(accept)).toEqual({ answered: true })
    expect(rings).toBe(1)
    expect((await plane.listMcpTasks(input))[0]?.links?.[0]?.opened).toBe(true)
    expect(dispatcher.dispatches).toEqual([
      {
        payload: { userId: 'user-a', sessionId: input.sessionId },
        idempotencyKey: `notify-clear:mcp-task-link:${input.taskId}:${LINK.key}`,
      },
    ])

    expect(await service.answerMcpTask({ ...accept, key: 'other' })).toEqual({ answered: false })
    expect(rings).toBe(1)
  } finally {
    off()
  }
})

it('is not reachable by a non-owner', async () => {
  const { plane, service, input } = await waitingOf()

  await expect(
    service.answerMcpTask({ ...input, userId: 'user-b', action: EMcpTaskLinkAction.Decline }),
  ).rejects.toThrow('session not found')
  expect((await plane.listMcpTasks(input))[0]?.links?.[0]?.opened).toBe(false)
})
