import { EMcpTaskLinkAction, EMcpTaskOutcome } from '@dltech/atlas-core'
import { expect } from 'bun:test'

import {
  APPROVAL_KEY,
  APPROVAL_SERVER,
  APPROVAL_TOOL,
  APPROVED_RESULT,
  approvalServerOf,
  type ApprovalServer,
} from '../../mcp-tasks/__tests__/approval-server'
import { describeHandoff, waitUntil, type HandoffContext } from '../../testing/handoff-suite'
import { openTasksOf, rowsOf, startTaskTurn, taskTurnKnobsOf } from './mcp-task-turn'

process.env.ATLAS_API_ORIGIN ??= 'http://127.0.0.1:3400'

const KNOBS = taskTurnKnobsOf('mcp-task-link')
const WAIT_MS = 45_000

let running: ApprovalServer | undefined

const serverOf = (): ApprovalServer => (running ??= approvalServerOf())

const linkOf = async (ctx: HandoffContext) => (await openTasksOf(ctx))[0]?.links?.[0]

const approvalOf = (): string => {
  const [taskId] = serverOf().created
  if (taskId === undefined) throw new Error('the tool call never created a task')
  return taskId
}

describeHandoff({
  name: 'an MCP task that waits for the operator to open a page',
  prompt: 'add a node',
  knobs: KNOBS,

  async start(ctx) {
    const server = serverOf()
    server.reset()
    return await startTaskTurn({
      ctx,
      knobs: KNOBS,
      server: APPROVAL_SERVER,
      url: server.url,
      tool: APPROVAL_TOOL,
      inFlight: async () =>
        await waitUntil({
          what: 'the link to reach the operator',
          check: async () => (await linkOf(ctx)) !== undefined,
          timeoutMs: WAIT_MS,
        }),
    })
  },

  async hostGone({ ctx }) {
    await ctx.rig.endMcpTaskLeases(ctx.sessionId)
    expect((await linkOf(ctx))?.opened).toBe(false)
    expect(serverOf().sent).toEqual([])
    expect(serverOf().cancels).toEqual([])
  },

  async beforeClaim(ctx) {
    const [task] = await openTasksOf(ctx)
    if (task === undefined) throw new Error('the task is gone')
    await ctx.rig.plane.answerMcpTaskLink({
      sessionId: ctx.sessionId,
      taskId: task.id,
      key: APPROVAL_KEY,
      action: EMcpTaskLinkAction.Accept,
    })
    await waitUntil({
      what: 'the other host to send the answer',
      check: async () => serverOf().sent.length === 1,
      timeoutMs: WAIT_MS,
    })
    serverOf().approve(approvalOf())
    await waitUntil({
      what: 'the other host to find the task ended',
      check: async () => (await openTasksOf(ctx)).length === 0,
      timeoutMs: WAIT_MS,
    })
  },

  async inFlight(ctx) {
    await waitUntil({
      what: 'the ending to reach the record',
      check: async () => (await rowsOf({ ctx, type: 'mcp-task-ended' })).length === 1,
      timeoutMs: WAIT_MS,
    })
  },

  async release() {},

  async settled(ctx) {
    await waitUntil({
      what: 'the woken turn',
      check: async () => (await rowsOf({ ctx, type: 'turn-ended' })).length >= 2,
      timeoutMs: WAIT_MS,
    })
    const ended = await rowsOf({ ctx, type: 'mcp-task-ended' })
    expect(ended).toHaveLength(1)
    expect(ended[0]?.event).toMatchObject({
      outcome: EMcpTaskOutcome.Completed,
      text: APPROVED_RESULT,
    })
    expect(serverOf().sent).toHaveLength(1)
    expect(serverOf().cancels).toEqual([])
  },

  async runs() {
    return serverOf().created.length
  },

  podRestart: 'survives',
})
