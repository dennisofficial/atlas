import { writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import type { HostKnobs, HostProcess, ReadEvent } from '../../testing/fault-rig'
import { POD_EFFECT_WAIT_MS, waitUntil, type HandoffContext } from '../../testing/handoff-suite'

const MCP_SERVERS_FILE = 'cloud-mcp-servers.json'

export const taskTurnKnobsOf = (
  name: string,
): HostKnobs & { modelRequestsFile: string; mcpServersFile: string } => {
  const run = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`
  return {
    plugins: true,
    drainCapMs: 1_000,
    mcpServersFile: MCP_SERVERS_FILE,
    modelRequestsFile: join(tmpdir(), `atlas-${name}-requests-${run}.jsonl`),
  }
}

export const rowsOf = async (args: {
  ctx: HandoffContext
  type: string
}): Promise<readonly ReadEvent[]> =>
  (await args.ctx.record()).filter((row) => row.type === args.type)

export const openTasksOf = async (ctx: HandoffContext) =>
  await ctx.rig.plane.listMcpTasks({ sessionId: ctx.sessionId })

const snapshotsOf = async (ctx: HandoffContext): Promise<number> =>
  (await ctx.record()).filter((row) => {
    if (row.type !== 'resource-loaded') return false
    const loaded = row.event as { resource?: string; fingerprint?: string }
    return loaded.resource === 'mcp-tools' && loaded.fingerprint !== undefined
  }).length

export const startTaskTurn = async (args: {
  ctx: HandoffContext
  knobs: ReturnType<typeof taskTurnKnobsOf>
  server: string
  url: string
  tool: string
  inFlight: () => Promise<void>
}): Promise<HostProcess> => {
  const { ctx, knobs } = args
  writeFileSync(knobs.modelRequestsFile, '')
  writeFileSync(
    ctx.path(MCP_SERVERS_FILE),
    `${JSON.stringify([
      { source: 'user', spec: { name: args.server, transport: { kind: 'http', url: args.url } } },
    ])}\n`,
  )
  const ready = ctx.gate('ready')
  const host = await ctx.rig.spawnHost({
    label: 'host-a',
    daemonUrl: ctx.daemon.url,
    workspace: ctx.workspace,
    knobs,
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
        { calls: [{ callId: 'c2', name: `mcp__${args.server}__${args.tool}`, input: {} }] },
        { text: 'the call is running as a task' },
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
    await args.inFlight()
    return host
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : String(error)
    throw new Error(`${message}\nhost logs:\n${host.logs().join('\n')}`)
  }
}
