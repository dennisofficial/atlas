import type { ControlPlane, McpTaskRow, McpTaskUpdate } from '@dltech/atlas-control'
import { EMcpTaskStatus, type JsonValue } from '@dltech/atlas-core'
import { MCP_TASK_CHECK_TIMEOUT_MS, type McpConfigPort } from '@dltech/atlas-plugin-mcp/pod'
import { EMPTY_MCP_CONTROL, EMcpToken } from '@dltech/atlas-plugin-sdk'
import { LogPort } from '@dltech/atlas-observability'
import { afterEach, describe, expect, it, vi } from 'bun:test'

import { MCP_TASK_LEASE_MS, McpTaskPoller } from '../poller'
import { mcpTaskRing } from '../ring'
import { STUB_DISCOVER, gateOf, mcpTaskStubOf } from './task-server'

const ROW_BASE = {
  sessionId: 'session-1',
  threadId: 'thread-1',
  toolCallId: 'call-1',
  server: 'docs',
  tool: 'index',
  discover: STUB_DISCOVER as unknown as JsonValue,
  status: EMcpTaskStatus.Working,
  statusMessage: null,
  link: null,
  linkAnswer: null,
  pollIntervalMs: 1_000,
  nextPollAt: new Date().toISOString(),
  leaseOwner: 'owner-1',
  leaseUntil: new Date(Date.now() + 60_000).toISOString(),
  unknownSince: null,
  cancelPending: false,
  endedAt: null,
  outcome: null,
}

const rowOf = (args: { id: string; serverTaskId: string; url: string }): McpTaskRow => ({
  ...ROW_BASE,
  id: args.id,
  serverUrl: args.url,
  serverTaskId: args.serverTaskId,
  startedAt: new Date().toISOString(),
})

const configOf = (url: string): McpConfigPort => ({
  read: async () => ({
    rows: [{ source: 'user', spec: { name: 'docs', transport: { kind: 'http', url } } }],
    rejections: [],
  }),
})

class SilentLog extends LogPort {
  record(): void {}
}

const rigOf = (args: {
  batches: McpTaskRow[][]
  url: string
  whileAsked?: () => void
  onUpdate?: () => void
}) => {
  const seen = {
    claimed: [] as string[][],
    updates: [] as McpTaskUpdate[],
    finished: [] as string[],
  }
  const plane = {
    claimMcpTasks: async (): Promise<McpTaskRow[]> => {
      const batch = args.batches.shift() ?? []
      seen.claimed.push(batch.map((row) => row.id))
      return batch
    },
    updateMcpTask: async (update: McpTaskUpdate): Promise<boolean> => {
      seen.updates.push(update)
      args.onUpdate?.()
      return true
    },
    finishMcpTask: async (params: { taskId: string }): Promise<boolean> => {
      seen.finished.push(params.taskId)
      return true
    },
    announceSession: async (): Promise<void> => {},
    nextMcpTaskPollAt: async (): Promise<string | undefined> => {
      args.whileAsked?.()
      return new Date(Date.now() + 20_000).toISOString()
    },
    releaseMcpTasks: async (): Promise<void> => {},
  } as unknown as ControlPlane
  const poller = new McpTaskPoller({
    plane,
    config: configOf(args.url),
    mcp: {
      of: () => ({
        ...EMPTY_MCP_CONTROL,
        token: async () => ({ kind: EMcpToken.Granted, accessToken: 'token-1' }),
      }),
    },
    log: new SilentLog(),
  })
  return { poller, seen }
}

const waitFor = async (args: {
  what: string
  timeoutMs?: number
  check: () => boolean
}): Promise<void> => {
  const deadline = Date.now() + (args.timeoutMs ?? 5_000)
  while (Date.now() < deadline) {
    if (args.check()) return
    await new Promise((resolve) => setTimeout(resolve, 25))
  }
  throw new Error(`timed out waiting for ${args.what}`)
}

const QUIET_TURNS = 200

const quietTurns = async (): Promise<void> => {
  for (let turn = 0; turn < QUIET_TURNS; turn += 1) {
    await new Promise((resolve) => setImmediate(resolve))
  }
}

afterEach(() => {
  vi.useRealTimers()
})

describe('the MCP task poller', () => {
  it('claims the next due task as soon as a check frees a slot, while another is still in flight', async () => {
    const server = mcpTaskStubOf()
    const held = gateOf()
    server.holds('slow', async () => {
      await held.opened
      return { status: 'working' }
    })
    const slow = rowOf({ id: 'row-slow', serverTaskId: 'slow', url: server.url })
    const fast = rowOf({ id: 'row-fast', serverTaskId: 'fast', url: server.url })
    const late = rowOf({ id: 'row-late', serverTaskId: 'late', url: server.url })
    const { poller, seen } = rigOf({ batches: [[slow, fast], [late]], url: server.url })
    try {
      poller.onApplicationBootstrap()
      await waitFor({
        what: 'the late task to be claimed while the slow one is held',
        check: () => seen.claimed.length >= 2,
      })
      expect(seen.claimed[1]).toEqual(['row-late'])
    } finally {
      held.open()
      await poller.beforeApplicationShutdown()
      await server.stop()
    }
  })

  it('keeps a ring that arrives while a check is running', async () => {
    const server = mcpTaskStubOf()
    const held = gateOf()
    server.holds('slow', async () => {
      await held.opened
      return { status: 'working' }
    })
    const slow = rowOf({ id: 'row-slow', serverTaskId: 'slow', url: server.url })
    const late = rowOf({ id: 'row-late', serverTaskId: 'late', url: server.url })
    const { poller, seen } = rigOf({ batches: [[slow], [late]], url: server.url })
    try {
      poller.onApplicationBootstrap()
      await waitFor({ what: 'the slow check to start', check: () => server.gets.length === 1 })
      mcpTaskRing.ring()
      await waitFor({
        what: 'the late task to be claimed after the ring',
        timeoutMs: 4_000,
        check: () => seen.claimed.length >= 2,
      })
    } finally {
      held.open()
      await poller.beforeApplicationShutdown()
      await server.stop()
    }
  })

  it('keeps a ring that arrives while it asks for the next check time', async () => {
    let rings = 0
    const { poller, seen } = rigOf({
      batches: [],
      url: 'http://127.0.0.1:1/mcp',
      whileAsked: () => {
        rings += 1
        if (rings === 1) mcpTaskRing.ring()
      },
    })
    try {
      poller.onApplicationBootstrap()
      await waitFor({
        what: 'a second claim after the ring',
        timeoutMs: 3_000,
        check: () => seen.claimed.length >= 2,
      })
    } finally {
      await poller.beforeApplicationShutdown()
    }
  })

  it('gives up on a check the server never answers at its timeout, well below the lease', async () => {
    vi.useFakeTimers()
    const server = mcpTaskStubOf()
    const held = gateOf()
    const asked = gateOf()
    const updated = gateOf()
    server.holds('stuck', async () => {
      asked.open()
      await held.opened
      return { status: 'working' }
    })
    const stuck = rowOf({ id: 'row-stuck', serverTaskId: 'stuck', url: server.url })
    const { poller, seen } = rigOf({
      batches: [[stuck]],
      url: server.url,
      onUpdate: updated.open,
    })
    try {
      poller.onApplicationBootstrap()
      await asked.opened

      vi.advanceTimersByTime(MCP_TASK_CHECK_TIMEOUT_MS - 1)
      await quietTurns()
      expect(seen.updates).toEqual([])

      vi.advanceTimersByTime(1)
      await updated.opened
      expect(seen.updates[0]).toMatchObject({
        statusMessage: "Can't reach the server",
        releaseLease: true,
      })
      expect(2 * MCP_TASK_CHECK_TIMEOUT_MS).toBeLessThan(MCP_TASK_LEASE_MS)
    } finally {
      held.open()
      await poller.beforeApplicationShutdown()
      await server.stop()
    }
  })
})
