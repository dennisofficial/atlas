import { EMcpTaskOutcome } from '@dltech/atlas-core'
import { expect } from 'bun:test'

import { describeHandoff, waitUntil, type HandoffContext } from '../../testing/handoff-suite'
import type { HostProcess, ReadEvent } from '../../testing/fault-rig'

const SERVER_URL = 'https://docs.example.com/mcp'
const POLLER = 'test-poller'

const rowsOf = async (args: { ctx: HandoffContext; type: string }): Promise<readonly ReadEvent[]> =>
  (await args.ctx.record()).filter((row) => row.type === args.type)

describeHandoff({
  name: 'an MCP task that ends while no host holds the session',
  prompt: 'start the index and stop',

  async start(ctx): Promise<HostProcess> {
    const hostA = await ctx.rig.spawnHost({
      label: 'host-a',
      daemonUrl: ctx.daemon.url,
      workspace: ctx.workspace,
      scripts: {
        [ctx.sessionId]: [{ text: 'the docs index is running as a task' }],
      },
    })
    await ctx.rig.claim({ sessionId: ctx.sessionId, label: 'host-a', timeoutMs: 30_000 })
    await waitUntil({
      what: 'the turn that started the task to end',
      check: async () => (await rowsOf({ ctx, type: 'turn-ended' })).length === 1,
    })
    const session = await ctx.rig.plane.readSession({ sessionId: ctx.sessionId })
    if (session === undefined) throw new Error('the session was not created')
    await ctx.rig.plane.startMcpTask({
      sessionId: ctx.sessionId,
      threadId: session.mainThreadId,
      toolCallId: 'call-1',
      server: 'docs',
      serverUrl: SERVER_URL,
      tool: 'index',
      serverTaskId: 'server-task-1',
      discover: { resultType: 'complete' },
      pollIntervalMs: 2_000,
    })
    return hostA
  },

  async beforeClaim(ctx) {
    const claimed = await ctx.rig.plane.claimMcpTasks({
      owner: POLLER,
      leaseMs: 60_000,
      limit: 10,
    })
    const task = claimed.find((row) => row.serverTaskId === 'server-task-1')
    if (task === undefined) throw new Error('the poller did not claim the open task')
    await ctx.rig.plane.finishMcpTask({
      taskId: task.id,
      leaseOwner: POLLER,
      outcome: EMcpTaskOutcome.Completed,
      text: 'The docs index holds 9 pages.',
    })
  },

  async inFlight(ctx) {
    await waitUntil({
      what: 'the ending to reach the record once',
      check: async () => (await rowsOf({ ctx, type: 'mcp-task-ended' })).length === 1,
    })
    expect(await rowsOf({ ctx, type: 'mcp-task-ended' })).toHaveLength(1)
    expect(await ctx.rig.plane.listMcpTasks({ sessionId: ctx.sessionId })).toEqual([])
  },

  async release() {},

  async settled(ctx) {
    await waitUntil({
      what: 'the woken turn to end',
      check: async () => (await rowsOf({ ctx, type: 'turn-ended' })).length === 2,
    })
    expect(await rowsOf({ ctx, type: 'turn-started' })).toHaveLength(2)
    expect(await rowsOf({ ctx, type: 'mcp-task-ended' })).toHaveLength(1)
  },

  async runs(ctx) {
    return (await rowsOf({ ctx, type: 'mcp-task-ended' })).length
  },
})
