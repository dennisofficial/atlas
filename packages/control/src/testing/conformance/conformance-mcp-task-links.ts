import { beforeEach, describe, expect, it } from 'bun:test'
import {
  EMcpTaskLinkAction,
  EMcpTaskOutcome,
  EMcpTaskStatus,
  ESessionStatus,
  ETurnCause,
  ETurnEndedBy,
  ETurnOutcome,
  type McpTaskLink,
} from '@dltech/atlas-core'

import type { ConformanceParams } from './conformance'
import {
  appendBodies,
  makeHarness,
  said,
  seedGranted,
  SESSION,
  THREAD,
  USER,
  type Harness,
} from './support'

const LINK: McpTaskLink = {
  key: 'approval',
  url: 'https://hosts.example.com/go/abc',
  message: 'Approve the new node',
}

const LEASE = { leaseMs: 60_000, limit: 10 }

const seedEndedTurn = async (harness: Harness): Promise<void> => {
  const epoch = await seedGranted(harness)
  await appendBodies({
    harness,
    epoch,
    bodies: [
      said('add a node'),
      { type: 'turn-started', turnId: 'turn-1', cause: ETurnCause.Input },
      {
        type: 'turn-ended',
        turnId: 'turn-1',
        outcome: ETurnOutcome.Completed,
        by: ETurnEndedBy.Agent,
      },
    ],
  })
}

export function describeControlPlaneMcpTaskLinks(params: ConformanceParams): void {
  describe(`ControlPlane MCP task links (${params.name})`, () => {
    let harness: Harness
    let taskId: string

    beforeEach(async () => {
      await params.reset()
      harness = makeHarness(params.makeStore())
      await seedEndedTurn(harness)
      const { task } = await harness.plane.startMcpTask({
        sessionId: SESSION,
        threadId: THREAD,
        toolCallId: 'call-1',
        server: 'hosts',
        serverUrl: 'https://hosts.example.com/mcp',
        tool: 'create_node',
        serverTaskId: 'server-task-1',
        discover: { resultType: 'complete' },
        pollIntervalMs: 2_000,
      })
      taskId = task.id
    })

    const wait = async (link: McpTaskLink = LINK) => {
      await harness.plane.claimMcpTasks({ owner: 'a', ...LEASE })
      await harness.plane.updateMcpTask({
        id: taskId,
        leaseOwner: 'a',
        status: EMcpTaskStatus.InputRequired,
        link,
        releaseLease: true,
      })
    }

    const answer = async (action: EMcpTaskLinkAction, key = LINK.key) =>
      await harness.plane.answerMcpTaskLink({ sessionId: SESSION, taskId, key, action })

    const claimed = async () => (await harness.plane.claimMcpTasks({ owner: 'b', ...LEASE }))[0]

    const shown = async () => (await harness.plane.listMcpTasks({ sessionId: SESSION }))[0]?.link

    const statuses = async () => {
      const [digest] = await harness.plane.listSessionDigests({
        userId: USER,
        sessionId: SESSION,
        limit: 1,
        withView: true,
      })
      const view = await harness.plane.readSessionView({ sessionId: SESSION, threadId: THREAD })
      const read = await harness.plane.readMarkReadSnapshot({ sessionId: SESSION })
      return {
        list: digest?.view?.status.state === ESessionStatus.WaitingForOperator,
        open: view.value.status.state === ESessionStatus.WaitingForOperator,
        read: read?.waiting,
      }
    }

    it('shows the link with its host, and marks the session as waiting for the operator', async () => {
      expect(await shown()).toBeUndefined()
      expect(await statuses()).toEqual({ list: false, open: false, read: false })

      await wait()

      expect(await shown()).toEqual({ ...LINK, host: 'hosts.example.com', opened: false })
      expect(await statuses()).toEqual({ list: true, open: true, read: true })
    })

    it('keeps an opened link on screen and hands the answer to the poller once', async () => {
      await wait()

      expect(await answer(EMcpTaskLinkAction.Accept)).toEqual({ answered: true })
      expect(await answer(EMcpTaskLinkAction.Accept)).toEqual({ answered: true })

      expect((await shown())?.opened).toBe(true)
      expect(await statuses()).toEqual({ list: true, open: true, read: true })
      expect((await claimed())?.linkAnswer).toEqual({
        key: LINK.key,
        action: EMcpTaskLinkAction.Accept,
        sent: false,
      })
    })

    it('takes a declined link off the screen and keeps following the task', async () => {
      await wait()

      expect(await answer(EMcpTaskLinkAction.Decline)).toEqual({ answered: true })

      expect(await shown()).toBeUndefined()
      expect(await statuses()).toEqual({ list: false, open: false, read: false })
      expect(await claimed()).toMatchObject({
        endedAt: null,
        linkAnswer: { key: LINK.key, action: EMcpTaskLinkAction.Decline, sent: false },
      })
    })

    it('cancels the task when the operator declines after opening, since a key is answered once', async () => {
      await wait()
      await answer(EMcpTaskLinkAction.Accept)

      expect(await answer(EMcpTaskLinkAction.Decline)).toEqual({ answered: true })

      expect(await harness.plane.listMcpTasks({ sessionId: SESSION })).toEqual([])
      expect(await claimed()).toMatchObject({
        cancelPending: true,
        outcome: EMcpTaskOutcome.Stopped,
      })
    })

    it('asks again when the task brings a new link', async () => {
      await wait()
      await answer(EMcpTaskLinkAction.Decline)
      await wait({ ...LINK, key: 'second' })

      expect(await shown()).toMatchObject({ key: 'second', opened: false })
      expect(await statuses()).toEqual({ list: true, open: true, read: true })
    })

    it('refuses an answer to a link that no longer waits', async () => {
      expect(await answer(EMcpTaskLinkAction.Accept)).toEqual({ answered: false })
      await wait()
      expect(await answer(EMcpTaskLinkAction.Accept, 'other')).toEqual({ answered: false })
      await harness.plane.stopMcpTask({ sessionId: SESSION, taskId })
      expect(await answer(EMcpTaskLinkAction.Accept)).toEqual({ answered: false })
      expect(await statuses()).toEqual({ list: false, open: false, read: false })
    })

    it('checks again at once when the answer arrives during a check', async () => {
      const later = '2026-11-02T12:00:30.000Z'
      const [task] = await harness.plane.claimMcpTasks({ owner: 'a', ...LEASE })
      const defer = async () =>
        await harness.plane.updateMcpTask({
          id: taskId,
          leaseOwner: 'a',
          status: EMcpTaskStatus.InputRequired,
          link: LINK,
          nextPollAt: later,
          claimedPollAt: task?.nextPollAt,
          releaseLease: true,
        })
      await harness.plane.updateMcpTask({
        id: taskId,
        leaseOwner: 'a',
        status: EMcpTaskStatus.InputRequired,
        link: LINK,
      })
      harness.setNow('2026-11-02T12:00:01.000Z')
      await answer(EMcpTaskLinkAction.Accept)

      expect(await defer()).toBe(true)
      expect(await claimed()).toMatchObject({ linkAnswer: { sent: false } })
    })

    it('waits for the next check when nothing happened during a check', async () => {
      const [task] = await harness.plane.claimMcpTasks({ owner: 'a', ...LEASE })
      await harness.plane.updateMcpTask({
        id: taskId,
        leaseOwner: 'a',
        nextPollAt: '2026-11-02T12:00:30.000Z',
        claimedPollAt: task?.nextPollAt,
        releaseLease: true,
      })
      expect(await claimed()).toBeUndefined()
    })

    it('refuses an answer from another session', async () => {
      await wait()
      await harness.plane.createSession({
        sessionId: 'other',
        userId: USER,
        projectId: null,
        mainThreadId: 'other-thread',
      })
      expect(
        await harness.plane.answerMcpTaskLink({
          sessionId: 'other',
          taskId,
          key: LINK.key,
          action: EMcpTaskLinkAction.Decline,
        }),
      ).toEqual({ answered: false })
      expect(await shown()).toBeDefined()
    })
  })
}
