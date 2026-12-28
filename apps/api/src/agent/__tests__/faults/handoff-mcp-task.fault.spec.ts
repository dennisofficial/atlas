import { EMcpTaskEndReason, EMcpTaskOutcome } from '@dltech/atlas-core'
import { expect } from 'bun:test'

import { MCP_TASK_LEASE_MS } from '../../mcp-tasks/poller'
import type { HostProcess } from '../../testing/fault-rig'
import {
  describeHandoff,
  EHandoffFault,
  POD_EFFECT_WAIT_MS,
  waitUntil,
  type HandoffContext,
} from '../../testing/handoff-suite'
import { recordedRequestsOf, type RecordedModelRequest } from '../../testing/model-requests'
import { TASK_ANSWER, TASK_SERVER, TASK_TOOL, taskServerOf } from './mcp-task-server'
import { openTasksOf, rowsOf, startTaskTurn, taskTurnKnobsOf } from './mcp-task-turn'

process.env.ATLAS_API_ORIGIN ??= 'http://127.0.0.1:3400'

const KNOBS = taskTurnKnobsOf('mcp-task')
const REQUESTS = KNOBS.modelRequestsFile
const TASK_END_WAIT_MS = 45_000

const tagOf = (name: string): string => `<${name}>`

const foldedOf = (text: string): string =>
  text.replaceAll('&lt;', '<').replaceAll('\\"', '"').replace(/\s+/g, ' ')

const promptOf = (request: RecordedModelRequest): string =>
  foldedOf(
    [
      ...request.assembled.system.map((part) => part.text ?? ''),
      ...request.assembled.messages.map((message) => JSON.stringify(message.message)),
    ].join('\n'),
  )

const wokenPromptsOf = (ctx: HandoffContext): readonly string[] =>
  recordedRequestsOf(REQUESTS)
    .filter((request) => request.sessionId === ctx.sessionId)
    .map(promptOf)
    .filter((prompt) => prompt.includes(tagOf('system-notice kind="mcp-task-ended"')))

const betweenOf = (args: { text: string; open: string; close: string }): string => {
  const from = args.text.indexOf(args.open)
  const to = args.text.indexOf(args.close, from)
  if (from < 0 || to < 0) throw new Error(`the woken turn carries no ${args.open}`)
  return args.text.slice(from + args.open.length, to)
}

const noticeOf = (system: string): string =>
  betweenOf({
    text: system,
    open: tagOf('system-notice kind="mcp-task-ended"'),
    close: tagOf('/system-notice'),
  })

const untrustedOf = (system: string): string =>
  betweenOf({
    text: system,
    open: tagOf('system-untrusted source="mcp:docs"'),
    close: tagOf('/system-untrusted'),
  })

const createdTaskIdOf = (): string => {
  const [taskId] = taskServerOf().created
  if (taskId === undefined) throw new Error('the tool call never created a task')
  return taskId
}

const startTask = async (ctx: HandoffContext): Promise<HostProcess> => {
  const server = taskServerOf()
  server.reset()
  return await startTaskTurn({
    ctx,
    knobs: KNOBS,
    server: TASK_SERVER,
    url: server.url,
    tool: TASK_TOOL,
    inFlight: async () => {
      const before = server.checks
      server.holdChecks()
      await waitUntil({
        what: 'host A to have a check in flight',
        check: async () => server.checks > before,
      })
    },
  })
}

const scenarioOf = (args: { name: string }): void =>
  describeHandoff({
    name: args.name,
    prompt: 'start the docs index',
    knobs: KNOBS,
    start: startTask,

    async hostGone({ ctx, fault }) {
      const leftMs = await ctx.rig.endMcpTaskLeases(ctx.sessionId)
      if (fault === EHandoffFault.Drain) {
        expect(leftMs).toEqual([])
        return
      }
      expect(leftMs).toHaveLength(1)
      expect(leftMs[0]).toBeGreaterThan(0)
      expect(leftMs[0]).toBeLessThanOrEqual(MCP_TASK_LEASE_MS)
    },

    async beforeClaim(ctx) {
      await taskServerOf().complete(createdTaskIdOf())
      await waitUntil({
        what: 'the other host to find the task ended',
        check: async () => (await openTasksOf(ctx)).length === 0,
        timeoutMs: TASK_END_WAIT_MS,
      })
    },

    async inFlight(ctx) {
      await waitUntil({
        what: 'the ending to reach the record once',
        check: async () => (await rowsOf({ ctx, type: 'mcp-task-ended' })).length === 1,
        timeoutMs: TASK_END_WAIT_MS,
      })
      expect(await openTasksOf(ctx)).toEqual([])
    },

    async release() {},

    async settled(ctx) {
      await waitUntil({
        what: 'the woken turn to read the ending',
        check: async () => wokenPromptsOf(ctx).length === 1,
        timeoutMs: POD_EFFECT_WAIT_MS,
      })
      const ended = await rowsOf({ ctx, type: 'mcp-task-ended' })
      expect(ended).toHaveLength(1)
      expect(ended[0]?.event).toMatchObject({
        server: TASK_SERVER,
        tool: TASK_TOOL,
        outcome: EMcpTaskOutcome.Completed,
        reason: EMcpTaskEndReason.Answered,
        text: TASK_ANSWER,
      })
      expect(await openTasksOf(ctx)).toEqual([])
      const [system] = wokenPromptsOf(ctx)
      if (system === undefined) throw new Error('the woken turn carried no task notice')
      const notice = noticeOf(system)
      expect(notice).toContain(`The '${TASK_SERVER}' MCP task for '${TASK_TOOL}' completed`)
      expect(notice).not.toContain(TASK_ANSWER)
      expect(untrustedOf(system)).toContain(TASK_ANSWER)
    },

    async runs() {
      return taskServerOf().created.length
    },

    podRestart: 'survives',
  })

scenarioOf({ name: 'an MCP task that ends while no host holds the session' })
