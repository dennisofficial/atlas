import { ControlPlane } from '@dltech/atlas-control'
import { PostgresControlStore } from '@dltech/atlas-control/postgres'
import { inboxEventOf, INBOX_KIND_EVENT } from '@dltech/atlas-core'
import type { McpConfigPort } from '@dltech/atlas-plugin-mcp/pod'
import { EMPTY_MCP_CONTROL, EMcpToken } from '@dltech/atlas-plugin-sdk'
import { LogPort } from '@dltech/atlas-observability'
import { useTestDatabase } from '@dltech/atlas-db/testing'
import { describe, expect, it } from 'bun:test'

import { McpTaskPoller } from '../poller'
import { STUB_DISCOVER, mcpTaskStubOf } from './task-server'

const testDb = useTestDatabase()

const TASK_IDS = ['index-a', 'index-b', 'index-c']

const CHECK_MS = 250

class SilentLog extends LogPort {
  record(): void {}
}

type Tally = { running: number; most: number; completed: number }

const configOf = (url: string): McpConfigPort => ({
  read: async () => ({
    rows: [{ source: 'user', spec: { name: 'docs', transport: { kind: 'http', url } } }],
    rejections: [],
  }),
})

const mcpOf = () => ({
  of: () => ({
    ...EMPTY_MCP_CONTROL,
    token: async () => ({ kind: EMcpToken.Granted as const, accessToken: 'token-1' }),
  }),
})

const endedCountsOf = async (args: {
  plane: ControlPlane
  sessionId: string
}): Promise<Record<string, number>> => {
  const inbox = await args.plane.readInbox({ sessionId: args.sessionId, afterId: 0, limit: 100 })
  const counts: Record<string, number> = {}
  for (const entry of inbox) {
    if (entry.kind !== INBOX_KIND_EVENT) continue
    const read = inboxEventOf(entry.payload)
    if (!read.ok) continue
    const event = read.event
    if (event.type !== 'mcp-task-ended') continue
    counts[event.taskId] = (counts[event.taskId] ?? 0) + 1
  }
  return counts
}

describe('two pollers on one database', () => {
  it('keeps each task to one checker and ends it once', async () => {
    const { db } = testDb()
    const plane = new ControlPlane({ store: new PostgresControlStore(db) })
    const sessionId = 'session-two-pollers'
    const threadId = 'thread-two-pollers'
    await plane.createSession({
      sessionId,
      userId: 'user-1',
      projectId: null,
      mainThreadId: threadId,
    })
    const server = mcpTaskStubOf()
    const tallies = new Map<string, Tally>(
      TASK_IDS.map((taskId) => [taskId, { running: 0, most: 0, completed: 0 }]),
    )
    for (const taskId of TASK_IDS) {
      server.holds(taskId, async () => {
        const tally = tallies.get(taskId)
        if (tally === undefined) throw new Error(`no tally for ${taskId}`)
        tally.running += 1
        tally.most = Math.max(tally.most, tally.running)
        await new Promise((resolve) => setTimeout(resolve, CHECK_MS))
        tally.running -= 1
        if (tally.completed > 0) return { status: 'working' }
        tally.completed += 1
        return {
          status: 'completed',
          result: { resultType: 'complete', content: [{ type: 'text', text: `${taskId} done` }] },
        }
      })
      await plane.startMcpTask({
        sessionId,
        threadId,
        toolCallId: `call-${taskId}`,
        server: 'docs',
        serverUrl: server.url,
        tool: 'index',
        serverTaskId: taskId,
        discover: STUB_DISCOVER,
        pollIntervalMs: 1_000,
      })
    }
    const pollers = ['poller-a', 'poller-b'].map(
      (owner) =>
        new McpTaskPoller({
          plane,
          config: configOf(server.url),
          mcp: mcpOf(),
          log: new SilentLog(),
        }),
    )
    try {
      for (const poller of pollers) poller.onApplicationBootstrap()
      const deadline = Date.now() + 40_000
      while (Date.now() < deadline) {
        if ((await plane.listMcpTasks({ sessionId })).length === 0) break
        await new Promise((resolve) => setTimeout(resolve, 100))
      }
      expect(await plane.listMcpTasks({ sessionId })).toEqual([])
      for (const taskId of TASK_IDS) {
        expect(tallies.get(taskId)?.most).toBe(1)
        expect(tallies.get(taskId)?.completed).toBe(1)
      }
      expect(await endedCountsOf({ plane, sessionId })).toEqual({
        'index-a': 1,
        'index-b': 1,
        'index-c': 1,
      })
    } finally {
      for (const poller of pollers) await poller.beforeApplicationShutdown()
      await server.stop()
    }
  }, 60_000)
})
