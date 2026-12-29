import { EMcpTaskLinkAction, EMcpTaskStatus, ENotifyMoment, GENESIS_HASH } from '@dltech/atlas-core'
import { NOTIFY_SEND_TASK_ID } from '@dltech/atlas-jobs/notify'
import { describe, expect, it } from 'bun:test'

import type { AnyTask, JobDispatch } from '../../../_core/ports/job-dispatcher'
import { checkMcpTask, type McpTaskCheckDeps } from '../check'
import { mcpTaskLinkNoticeOf } from '../link-notice'
import { approvalServerOf, APPROVAL_KEY, APPROVAL_MESSAGE, APPROVAL_PAGE } from './approval-server'
import { harnessOf, rowOf } from './check-harness'

const LINK = { key: APPROVAL_KEY, url: APPROVAL_PAGE, message: APPROVAL_MESSAGE }

const withServer = async (
  run: (args: {
    server: ReturnType<typeof approvalServerOf>
    harness: ReturnType<typeof harnessOf>
    task: ReturnType<typeof rowOf>
  }) => Promise<void>,
): Promise<void> => {
  const server = approvalServerOf()
  try {
    const task = rowOf({ serverUrl: server.url, serverTaskId: server.open() })
    await run({ server, harness: harnessOf({ url: server.url }), task })
  } finally {
    await server.stop()
  }
}

const checkOf = async (args: { task: ReturnType<typeof rowOf>; deps: McpTaskCheckDeps }) =>
  await checkMcpTask({ ...args, owner: 'owner-1' })

describe('one check of a task that waits for a page', () => {
  it('saves the link, announces it and tells the operator once', async () => {
    await withServer(async ({ harness, task }) => {
      const noticed: string[] = []
      const deps = {
        ...harness.deps,
        linkNotice: async (args: { key: string }) => {
          noticed.push(args.key)
        },
      }
      await checkOf({ task, deps })
      await checkOf({
        task: {
          ...task,
          status: EMcpTaskStatus.InputRequired,
          statusMessage: 'Waiting for approval',
          links: [LINK],
        },
        deps,
      })

      expect(harness.updates[0]).toMatchObject({
        status: EMcpTaskStatus.InputRequired,
        links: [LINK],
      })
      expect(harness.announced).toEqual(['session-1'])
      expect(noticed).toEqual([APPROVAL_KEY])
      expect(harness.finished).toEqual([])
    })
  })

  it('keeps following when the notice fails', async () => {
    await withServer(async ({ harness, task }) => {
      const linkNotice = async (): Promise<never> => {
        throw new Error('the push service is down')
      }
      await checkOf({ task, deps: { ...harness.deps, linkNotice } })
      expect(harness.updates).toHaveLength(1)
    })
  })

  it('never sends an answer twice, nor one that belongs to an earlier link', async () => {
    await withServer(async ({ server, harness, task }) => {
      const accept = { key: APPROVAL_KEY, action: EMcpTaskLinkAction.Accept, sent: true }
      const waiting = { ...task, status: EMcpTaskStatus.InputRequired, links: [LINK] }
      await checkOf({ task: { ...waiting, linkAnswers: [accept] }, deps: harness.deps })
      await checkOf({
        task: { ...waiting, linkAnswers: [{ ...accept, key: 'earlier', sent: false }] },
        deps: harness.deps,
      })
      expect(server.sent).toEqual([])
    })
  })

  it('saves a result that is delivered once even when the first saves fail', async () => {
    await withServer(async ({ server, harness, task }) => {
      server.approve(task.serverTaskId)
      let failures = 2
      const plane = {
        ...harness.deps.plane,
        finishMcpTask: async (args: Parameters<typeof harness.deps.plane.finishMcpTask>[0]) => {
          if (failures > 0) {
            failures -= 1
            throw new Error('the database is away')
          }
          return await harness.deps.plane.finishMcpTask(args)
        },
      }
      await checkOf({ task, deps: { ...harness.deps, plane, sleep: async () => {} } })

      expect(server.state.gets).toBe(1)
      expect(harness.finished).toHaveLength(1)
      expect(harness.finished[0]?.text).toContain('one-time-secret')
    })
  })
})

describe('telling the operator about a page', () => {
  it('sends one waiting-for-you notice per link', async () => {
    const dispatched: { taskId: string; payload: unknown; idempotencyKey: string }[] = []
    const notice = mcpTaskLinkNoticeOf({
      plane: {
        readThread: async () => ({
          threadId: 'thread-1',
          sessionId: 'session-1',
          headSeq: 7,
          headHash: GENESIS_HASH,
          visibility: 'visible',
        }),
      },
      dispatcher: {
        dispatch: async <TTask extends AnyTask>(args: JobDispatch<TTask>) => {
          dispatched.push({
            taskId: args.task.id,
            payload: args.payload,
            idempotencyKey: args.idempotencyKey,
          })
          return { runId: 'run-1' }
        },
      },
    })
    await notice({ task: rowOf(), key: APPROVAL_KEY })

    expect(dispatched).toEqual([
      {
        taskId: NOTIFY_SEND_TASK_ID,
        payload: {
          sessionId: 'session-1',
          threadId: 'thread-1',
          seq: 8,
          moment: ENotifyMoment.WaitingForYou,
        },
        idempotencyKey: `notify:mcp-task-link:task-row-1:${APPROVAL_KEY}`,
      },
    ])
  })
})
