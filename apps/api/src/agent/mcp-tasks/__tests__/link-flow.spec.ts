import { ControlPlane, type McpTaskRow } from '@dltech/atlas-control'
import { PostgresControlStore } from '@dltech/atlas-control/postgres'
import { EMcpTaskLinkAction, inboxEventOf, INBOX_KIND_EVENT } from '@dltech/atlas-core'
import { useTestDatabase } from '@dltech/atlas-db/testing'
import { LogPort } from '@dltech/atlas-observability'
import { EMPTY_MCP_CONTROL, EMcpToken } from '@dltech/atlas-plugin-sdk'
import { afterEach, beforeEach, describe, expect, it } from 'bun:test'

import { McpTaskPoller } from '../poller'
import { ringMcpTasks } from '../ring'
import {
  APPROVAL_KEY,
  APPROVAL_MESSAGE,
  APPROVAL_PAGE,
  APPROVAL_SERVER,
  APPROVAL_TOOL,
  APPROVED_RESULT,
  approvalServerOf,
  DENIED_RESULT,
  EXPIRED_RESULT,
  type ApprovalServer,
} from './approval-server'
import { STUB_DISCOVER } from './task-server'

const testDb = useTestDatabase()

const SESSION = 'session-links'
const WAIT_MS = 15_000

class SilentLog extends LogPort {
  record(): void {}
}

const waitFor = async (args: { what: string; check: () => Promise<boolean> }): Promise<void> => {
  const deadline = Date.now() + WAIT_MS
  while (Date.now() < deadline) {
    if (await args.check()) return
    await Bun.sleep(50)
  }
  throw new Error(`timed out waiting for ${args.what}`)
}

describe('an MCP task that asks the operator to open a page', () => {
  let server: ApprovalServer
  let plane: ControlPlane
  let poller: McpTaskPoller
  let notices: { task: McpTaskRow; key: string }[]
  let serverTaskId: string
  let taskId: string

  const pollerOf = (): McpTaskPoller => {
    const started = new McpTaskPoller({
      plane,
      config: {
        read: async () => ({
          rows: [
            {
              source: 'user',
              spec: { name: APPROVAL_SERVER, transport: { kind: 'http', url: server.url } },
            },
          ],
          rejections: [],
        }),
      },
      mcp: {
        of: () => ({
          ...EMPTY_MCP_CONTROL,
          token: async () => ({ kind: EMcpToken.Granted as const, accessToken: 'token-1' }),
        }),
      },
      log: new SilentLog(),
      linkNotice: async (notice) => {
        notices.push(notice)
      },
    })
    started.onApplicationBootstrap()
    return started
  }

  const allShown = async () => (await plane.listMcpTasks({ sessionId: SESSION }))[0]?.links

  const shown = async () => (await allShown())?.[0]

  const endings = async (): Promise<{ outcome: string; text: string }[]> =>
    (await plane.readInbox({ sessionId: SESSION, afterId: 0, limit: 100 })).flatMap((entry) => {
      const read = entry.kind === INBOX_KIND_EVENT ? inboxEventOf(entry.payload) : undefined
      if (read?.ok !== true || read.event.type !== 'mcp-task-ended') return []
      return [{ outcome: read.event.outcome, text: read.event.text }]
    })

  const ended = async () => {
    await waitFor({ what: 'the ending', check: async () => (await endings()).length > 0 })
    return await endings()
  }

  const answer = async (action: EMcpTaskLinkAction, key = APPROVAL_KEY) => {
    const answered = await plane.answerMcpTaskLink({
      sessionId: SESSION,
      taskId,
      key,
      action,
    })
    ringMcpTasks()
    return answered
  }

  const accepted = async () => {
    await answer(EMcpTaskLinkAction.Accept)
    await waitFor({ what: 'the accept', check: async () => server.sent.length > 0 })
  }

  const checkedAgain = async () => {
    const from = server.state.gets
    await waitFor({ what: 'two more checks', check: async () => server.state.gets >= from + 2 })
  }

  beforeEach(async () => {
    server = approvalServerOf()
    plane = new ControlPlane({ store: new PostgresControlStore(testDb().db) })
    notices = []
    await plane.createSession({
      sessionId: SESSION,
      userId: 'user-1',
      projectId: null,
      mainThreadId: 'thread-links',
    })
    serverTaskId = server.open()
    const started = await plane.startMcpTask({
      sessionId: SESSION,
      threadId: 'thread-links',
      toolCallId: 'call-1',
      server: APPROVAL_SERVER,
      serverUrl: server.url,
      tool: APPROVAL_TOOL,
      serverTaskId,
      discover: STUB_DISCOVER,
      pollIntervalMs: 1_000,
    })
    taskId = started.task.id
    poller = pollerOf()
    await waitFor({ what: 'the link', check: async () => (await shown()) !== undefined })
  })

  afterEach(async () => {
    await poller.beforeApplicationShutdown()
    await server.stop()
  })

  it('shows the link and answers nothing by itself', async () => {
    await checkedAgain()

    expect(await shown()).toEqual({
      key: APPROVAL_KEY,
      url: APPROVAL_PAGE,
      host: 'hosts.example.com',
      message: APPROVAL_MESSAGE,
      opened: false,
    })
    expect(notices.map((notice) => notice.key)).toEqual([APPROVAL_KEY])
    expect(server.sent).toEqual([])
    expect(server.cancels).toEqual([])
    expect(server.undeclared).toEqual([])
    expect(await endings()).toEqual([])
  }, 30_000)

  it('follows an opened page until it is approved, and wakes the thread once', async () => {
    await accepted()
    await checkedAgain()

    expect(server.sent).toEqual([{ taskId: serverTaskId, key: APPROVAL_KEY, action: 'accept' }])
    expect((await shown())?.opened).toBe(true)
    expect(notices).toHaveLength(1)

    server.work(serverTaskId)
    await waitFor({ what: 'the link to go', check: async () => (await shown()) === undefined })
    server.approve(serverTaskId)

    expect(await ended()).toEqual([{ outcome: 'completed', text: APPROVED_RESULT }])
    expect(server.cancels).toEqual([])
  }, 30_000)

  it('follows a task that asks for two pages at once until both are answered', async () => {
    server.askFor({ taskId: serverTaskId, keys: [APPROVAL_KEY, 'sign-in'] })
    await waitFor({
      what: 'both links',
      check: async () => (await allShown())?.length === 2,
    })
    await waitFor({ what: 'both notices', check: async () => notices.length >= 2 })
    expect(notices.map((notice) => notice.key)).toEqual([APPROVAL_KEY, 'sign-in'])

    await answer(EMcpTaskLinkAction.Accept)
    await answer(EMcpTaskLinkAction.Accept, 'sign-in')
    await waitFor({ what: 'both accepts', check: async () => server.sent.length >= 2 })
    await checkedAgain()
    expect(server.sent.map((sent) => sent.key).sort()).toEqual([APPROVAL_KEY, 'sign-in'])
    expect((await allShown())?.map((link) => link.opened)).toEqual([true, true])

    server.askFor({ taskId: serverTaskId, keys: ['sign-in'] })
    await waitFor({
      what: 'one link to go',
      check: async () => (await allShown())?.length === 1,
    })
    expect(await endings()).toEqual([])
    server.approve(serverTaskId)

    expect(await ended()).toEqual([{ outcome: 'completed', text: APPROVED_RESULT }])
    expect(server.cancels).toEqual([])
    expect(notices).toHaveLength(2)
  }, 30_000)

  it('reports a request that was denied on the page', async () => {
    await accepted()
    server.deny(serverTaskId)

    expect(await ended()).toEqual([{ outcome: 'failed', text: DENIED_RESULT }])
  }, 30_000)

  it('sends a decline and reports the denial', async () => {
    await answer(EMcpTaskLinkAction.Decline)

    expect(await ended()).toEqual([{ outcome: 'failed', text: DENIED_RESULT }])
    expect(server.sent).toEqual([{ taskId: serverTaskId, key: APPROVAL_KEY, action: 'decline' }])
    expect(server.cancels).toEqual([])
  }, 30_000)

  it('reports a request that expired while nobody answered', async () => {
    server.expire(serverTaskId)

    expect(await ended()).toEqual([{ outcome: 'failed', text: EXPIRED_RESULT }])
    expect(await shown()).toBeUndefined()
  }, 30_000)

  it('cancels at the server when the operator stops it', async () => {
    await plane.stopMcpTask({ sessionId: SESSION, taskId })
    ringMcpTasks()

    await waitFor({ what: 'the cancel', check: async () => server.cancels.length > 0 })
    expect(server.cancels).toEqual([serverTaskId])
    expect(await shown()).toBeUndefined()
    expect(await endings()).toEqual([{ outcome: 'stopped', text: '' }])
  }, 30_000)

  it('sends the answer again after the server was down, and only until it took it', async () => {
    server.state.updatesFail = true
    await answer(EMcpTaskLinkAction.Accept)
    await checkedAgain()
    expect(server.sent).toEqual([])

    server.state.updatesFail = false
    await waitFor({ what: 'the accept', check: async () => server.sent.length > 0 })
    await checkedAgain()
    expect(server.sent).toHaveLength(1)
  }, 30_000)

  it('keeps the link and its answer when the API restarts', async () => {
    await accepted()
    await poller.beforeApplicationShutdown()
    poller = pollerOf()
    await checkedAgain()

    expect((await shown())?.opened).toBe(true)
    expect(server.sent).toHaveLength(1)
    expect(notices).toHaveLength(1)
    server.approve(serverTaskId)
    expect(await ended()).toEqual([{ outcome: 'completed', text: APPROVED_RESULT }])
  }, 30_000)

  it('keeps an answer that arrives while a check is in flight', async () => {
    server.state.slowGetMs = 700
    server.state.pollMs = 30_000
    const from = server.state.gets
    await waitFor({ what: 'a check in flight', check: async () => server.state.gets > from })
    await answer(EMcpTaskLinkAction.Accept)

    await waitFor({ what: 'the accept', check: async () => server.sent.length > 0 })
    expect((await shown())?.opened).toBe(true)
  }, 30_000)
})
