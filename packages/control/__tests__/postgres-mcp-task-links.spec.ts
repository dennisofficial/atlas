import { beforeEach, describe, expect, it } from 'bun:test'

import { EMcpTaskLinkAction, EMcpTaskOutcome, EMcpTaskStatus } from '@dltech/atlas-core'
import { useTestDatabase } from '@dltech/atlas-db/testing'

import { ControlPlane } from '../src/control-plane'
import { PostgresControlStore } from '../src/postgres'
import { createSessionParams } from '../src/testing/conformance/support'

const testDb = useTestDatabase()

const SESSION = 'mtl-session'
const THREAD = 'mtl-thread'
const LINK = { key: 'approval', url: 'https://hosts.example.com/go/abc', message: 'Approve it' }
const SECOND = { ...LINK, key: 'second' }
const ACCEPT = { key: LINK.key, action: EMcpTaskLinkAction.Accept, sent: false }
const LOCK_WAIT_MS = 10_000

describe('the links of an MCP task in Postgres', () => {
  let plane: ControlPlane
  let taskId: string

  beforeEach(async () => {
    plane = new ControlPlane({ store: new PostgresControlStore(testDb().db) })
    await plane.createSession(createSessionParams({ sessionId: SESSION, mainThreadId: THREAD }))
    const { task } = await plane.startMcpTask({
      sessionId: SESSION,
      threadId: THREAD,
      toolCallId: 'call-1',
      server: 'hosts',
      serverUrl: 'https://hosts.example.com/mcp',
      tool: 'create_node',
      serverTaskId: 'server-task-1',
      discover: {},
      pollIntervalMs: 2_000,
    })
    taskId = task.id
  })

  const store = async (args: { link: unknown; linkAnswer: unknown }): Promise<void> => {
    await testDb().pool.query(
      `UPDATE "McpTask" SET "status" = $2, "link" = $3, "linkAnswer" = $4 WHERE "id" = $1`,
      [
        taskId,
        EMcpTaskStatus.InputRequired,
        JSON.stringify(args.link),
        args.linkAnswer === null ? null : JSON.stringify(args.linkAnswer),
      ],
    )
  }

  const stored = async () => {
    const { rows } = await testDb().pool.query(
      `SELECT "link", "linkAnswer" FROM "McpTask" WHERE "id" = $1`,
      [taskId],
    )
    return rows[0]
  }

  const answer = async (action: EMcpTaskLinkAction, key = LINK.key) =>
    await plane.answerMcpTaskLink({ sessionId: SESSION, taskId, key, action })

  const claim = async (owner: string) =>
    (await plane.claimMcpTasks({ owner, leaseMs: 60_000, limit: 1 }))[0]

  const waits = async (): Promise<boolean> => {
    const read = await new PostgresControlStore(testDb().db).transact((tx) =>
      tx.readDigestViews({ sessionIds: [SESSION], threadIds: [THREAD] }),
    )
    return read.openLinkSessionIds.has(SESSION)
  }

  const aWriterWaits = async (): Promise<void> => {
    const deadline = Date.now() + LOCK_WAIT_MS
    while (Date.now() < deadline) {
      const { rows } = await testDb().pool.query(
        `SELECT 1 FROM pg_stat_activity
         WHERE datname = current_database() AND wait_event_type = 'Lock'`,
      )
      if (rows.length > 0) return
      await Bun.sleep(20)
    }
    throw new Error('no transaction waited for the task row')
  }

  const whileTheRowIsHeld = async <T>(args: {
    sql: string
    params: unknown[]
    run: () => Promise<T>
  }): Promise<T> => {
    const holder = await testDb().pool.connect()
    try {
      await holder.query('BEGIN')
      await holder.query(args.sql, args.params)
      const running = args.run()
      await aWriterWaits()
      await holder.query('COMMIT')
      return await running
    } finally {
      holder.release()
    }
  }

  it('reads an answer that an earlier release saved, and keeps its form for one link', async () => {
    await store({ link: LINK, linkAnswer: ACCEPT })

    expect(await waits()).toBe(true)
    expect(await claim('a')).toMatchObject({ links: [LINK], linkAnswers: [ACCEPT] })

    await plane.updateMcpTask({
      id: taskId,
      leaseOwner: 'a',
      links: [LINK],
      sentLinkKeys: [LINK.key],
      releaseLease: true,
    })
    expect(await stored()).toEqual({ link: LINK, linkAnswer: { ...ACCEPT, sent: true } })
  })

  it('takes a link that an earlier release saw declined as answered', async () => {
    await store({ link: LINK, linkAnswer: { ...ACCEPT, action: EMcpTaskLinkAction.Decline } })
    expect(await waits()).toBe(false)
  })

  it('saves several links and answers as lists', async () => {
    await store({ link: [LINK, SECOND], linkAnswer: null })
    await answer(EMcpTaskLinkAction.Accept)
    await answer(EMcpTaskLinkAction.Accept, SECOND.key)
    expect(await stored()).toEqual({
      link: [LINK, SECOND],
      linkAnswer: [ACCEPT, { ...ACCEPT, key: SECOND.key }],
    })
  })

  it('refuses an answer to a link that a check takes away at the same time', async () => {
    await store({ link: [LINK, SECOND], linkAnswer: null })

    const answered = await whileTheRowIsHeld({
      sql: `UPDATE "McpTask" SET "link" = $2 WHERE "id" = $1`,
      params: [taskId, JSON.stringify(SECOND)],
      run: async () => await answer(EMcpTaskLinkAction.Accept),
    })

    expect(answered).toEqual({ answered: false })
    expect((await stored()).linkAnswer).toBeNull()
  })

  it('ends a task while the operator answers it, without a deadlock', async () => {
    await store({ link: LINK, linkAnswer: ACCEPT })
    const finish = async () =>
      await plane.finishMcpTask({ taskId, outcome: EMcpTaskOutcome.Completed, text: 'done' })

    const [ended, declined] = await whileTheRowIsHeld({
      sql: `SELECT 1 FROM "McpTask" WHERE "id" = $1 FOR UPDATE`,
      params: [taskId],
      run: async () => await Promise.all([finish(), answer(EMcpTaskLinkAction.Decline)]),
    })

    expect([ended, declined.answered].filter(Boolean)).toHaveLength(1)
    expect(await plane.listMcpTasks({ sessionId: SESSION })).toEqual([])
  })
})
