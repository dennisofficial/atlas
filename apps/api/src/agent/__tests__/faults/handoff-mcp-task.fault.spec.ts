import { writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { EMcpTaskEndReason, EMcpTaskOutcome } from '@dltech/atlas-core'
import { expect } from 'bun:test'

import { MCP_TASK_LEASE_MS } from '../../mcp-tasks/poller'
import type { HostKnobs, HostProcess, ReadEvent } from '../../testing/fault-rig'
import {
  describeHandoff,
  EHandoffFault,
  POD_EFFECT_WAIT_MS,
  waitUntil,
  type HandoffContext,
} from '../../testing/handoff-suite'
import { recordedRequestsOf, type RecordedModelRequest } from '../../testing/model-requests'
import { TASK_ANSWER, TASK_SERVER, TASK_TOOL, taskServerOf } from './mcp-task-server'

process.env.ATLAS_API_ORIGIN ??= 'http://127.0.0.1:3400'

const TOOL = `mcp__${TASK_SERVER}__${TASK_TOOL}`
const MCP_SERVERS_FILE = 'cloud-mcp-servers.json'
const RUN = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`
const REQUESTS = join(tmpdir(), `atlas-mcp-task-requests-${RUN}.jsonl`)
const KNOBS: HostKnobs = {
  plugins: true,
  drainCapMs: 1_000,
  mcpServersFile: MCP_SERVERS_FILE,
  modelRequestsFile: REQUESTS,
}
const TASK_END_WAIT_MS = 45_000

const tagOf = (name: string): string => `<${name}>`

const rowsOf = async (args: { ctx: HandoffContext; type: string }): Promise<readonly ReadEvent[]> =>
  (await args.ctx.record()).filter((row) => row.type === args.type)

const openTasksOf = async (ctx: HandoffContext) =>
  await ctx.rig.plane.listMcpTasks({ sessionId: ctx.sessionId })

const snapshotsOf = async (ctx: HandoffContext): Promise<number> =>
  (await ctx.record()).filter((row) => {
    if (row.type !== 'resource-loaded') return false
    const loaded = row.event as { resource?: string; fingerprint?: string }
    return loaded.resource === 'mcp-tools' && loaded.fingerprint !== undefined
  }).length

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
  writeFileSync(REQUESTS, '')
  writeFileSync(
    ctx.path(MCP_SERVERS_FILE),
    `${JSON.stringify([
      { source: 'user', spec: { name: TASK_SERVER, transport: { kind: 'http', url: server.url } } },
    ])}\n`,
  )
  const ready = ctx.gate('ready')
  const hostA = await ctx.rig.spawnHost({
    label: 'host-a',
    daemonUrl: ctx.daemon.url,
    workspace: ctx.workspace,
    knobs: KNOBS,
    scripts: {
      [ctx.sessionId]: [
        {
          calls: [
            {
              callId: 'c1',
              name: 'bash',
              input: { description: 'wait for the tool list', command: `cat '${ready}'` },
            },
          ],
        },
        { calls: [{ callId: 'c2', name: TOOL, input: {} }] },
        { text: 'the docs index is running as a task' },
      ],
    },
  })
  await ctx.rig.claim({ sessionId: ctx.sessionId, label: 'host-a', timeoutMs: 30_000 })
  try {
    await waitUntil({
      what: 'the MCP tool snapshot to load',
      check: async () => (await snapshotsOf(ctx)) >= 1,
      timeoutMs: POD_EFFECT_WAIT_MS,
    })
    await ctx.release('ready')
    await waitUntil({
      what: 'the open task row',
      check: async () => (await openTasksOf(ctx)).length === 1,
      timeoutMs: POD_EFFECT_WAIT_MS,
    })
    await waitUntil({
      what: 'the turn that started the task to end',
      check: async () => (await rowsOf({ ctx, type: 'turn-ended' })).length === 1,
      timeoutMs: POD_EFFECT_WAIT_MS,
    })
    const before = server.checks
    server.holdChecks()
    await waitUntil({
      what: 'host A to have a check in flight',
      check: async () => server.checks > before,
    })
    return hostA
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : String(error)
    throw new Error(`${message}\nhostA logs:\n${hostA.logs().join('\n')}`)
  }
}

const scenarioOf = (args: { name: string }): void =>
  describeHandoff({
    name: args.name,
    prompt: 'start the docs index',
    knobs: KNOBS,
    start: startTask,

    async hostGone({ ctx, fault }) {
      const leases = await ctx.rig.endMcpTaskLeases(ctx.sessionId)
      if (fault === EHandoffFault.Drain) {
        expect(leases).toEqual([])
        return
      }
      expect(leases).toHaveLength(1)
      expect(leases[0]?.leftMs).toBeGreaterThan(0)
      expect(leases[0]?.leftMs).toBeLessThanOrEqual(MCP_TASK_LEASE_MS)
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
