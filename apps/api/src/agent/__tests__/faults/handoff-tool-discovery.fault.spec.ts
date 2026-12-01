import { writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { expect } from 'bun:test'

import { TOOL_SEARCH_NAME } from '@dltech/atlas-core'

import type { HostProcess, ReadEvent } from '../../testing/fault-rig'
import {
  describeHandoff,
  POD_EFFECT_WAIT_MS,
  waitUntil,
  type HandoffContext,
  type HandoffScenario,
} from '../../testing/handoff-suite'
import { recordedRequestsOf, type RecordedModelRequest } from '../../testing/model-requests'
import { callIdOf } from './fault-support'
import { FIXTURE_ANSWER, FIXTURE_TOOL } from './mcp-effect-fixture'

process.env.ATLAS_API_ORIGIN ??= 'http://127.0.0.1:3400'

const RUN = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`
const REQUESTS = join(tmpdir(), `atlas-tool-discovery-requests-${RUN}.jsonl`)
const SERVER = 'fixture'
const TOOL = `mcp__${SERVER}__${FIXTURE_TOOL}`
const FIXTURE = join(import.meta.dir, 'mcp-effect-fixture.ts')
const WARMUP_CALL_ID = 'c1'
const SEARCH_CALL_ID = 'c2'
const GATE_CALL_ID = 'c3'
const USE_CALL_ID = 'c4'
const MCP_SERVERS_FILE = 'cloud-mcp-servers.json'
const KNOBS = {
  plugins: true,
  drainCapMs: 1_000,
  mcpServersFile: MCP_SERVERS_FILE,
  modelRequestsFile: REQUESTS,
}

const bootIds = new WeakMap<HandoffContext, string>()

const podBootChanged = (ctx: HandoffContext): boolean => bootIds.get(ctx) !== ctx.daemon.bootId

const requestsOf = (args: { ctx: HandoffContext; host: string }): RecordedModelRequest[] =>
  recordedRequestsOf(REQUESTS).filter(
    (request) => request.sessionId === args.ctx.sessionId && request.host === args.host,
  )

const firstRequestOf = async (args: {
  ctx: HandoffContext
  host: string
}): Promise<RecordedModelRequest> => {
  await waitUntil({
    what: `the first model request from ${args.host}`,
    check: async () => requestsOf(args).length > 0,
    timeoutMs: POD_EFFECT_WAIT_MS,
  })
  const [first] = requestsOf(args)
  if (first === undefined) throw new Error(`${args.host} sent the session no model request`)
  return first
}

const rowsOf = async (ctx: HandoffContext, type: string, callId: string): Promise<ReadEvent[]> =>
  (await ctx.events()).filter((row) => row.type === type && callIdOf(row) === callId)

const discoveriesOf = async (ctx: HandoffContext): Promise<readonly string[]> =>
  (await ctx.events()).flatMap((row) => {
    if (row.type !== 'tool-result' || callIdOf(row) !== SEARCH_CALL_ID) return []
    const event = row.event as { discoveredTools?: readonly string[] }
    return event.discoveredTools ?? []
  })

const snapshotsOf = async (ctx: HandoffContext): Promise<number> =>
  (await ctx.record()).filter((row) => {
    if (row.type !== 'resource-loaded') return false
    const loaded = row.event as { resource?: string; fingerprint?: string }
    return loaded.resource === 'mcp-tools' && loaded.fingerprint !== undefined
  }).length

const rowsOfFixture = (args: { runs: string; started: string; gate: string }): string =>
  JSON.stringify([
    {
      source: 'user',
      spec: {
        name: SERVER,
        transport: {
          kind: 'stdio',
          command: process.execPath,
          args: [FIXTURE, args.runs, args.started, args.gate],
        },
      },
    },
  ])

const startDiscovery = async (ctx: HandoffContext): Promise<HostProcess> => {
  bootIds.set(ctx, ctx.daemon.bootId)
  writeFileSync(REQUESTS, '')
  const runs = ctx.path('runs')
  const started = ctx.path('started')
  const ready = ctx.gate('ready')
  const gate = ctx.gate('gate')
  const mcpGate = ctx.path('mcp-gate')
  writeFileSync(mcpGate, '')
  writeFileSync(ctx.path(MCP_SERVERS_FILE), `${rowsOfFixture({ runs, started, gate: mcpGate })}\n`)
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
              callId: WARMUP_CALL_ID,
              name: 'bash',
              input: { description: 'wait for the tool list', command: `cat '${ready}'` },
            },
          ],
        },
        { calls: [{ callId: SEARCH_CALL_ID, name: TOOL_SEARCH_NAME, input: { query: 'count' } }] },
        {
          calls: [
            {
              callId: GATE_CALL_ID,
              name: 'bash',
              input: { description: 'wait for the handoff', command: `cat '${gate}'` },
            },
          ],
        },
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
      what: 'the search to discover the MCP tool',
      check: async () => (await discoveriesOf(ctx)).flat().includes(TOOL),
      timeoutMs: POD_EFFECT_WAIT_MS,
    })
    await waitUntil({
      what: 'the gate call to be in flight',
      check: async () => (await rowsOf(ctx, 'tool-dispatched', GATE_CALL_ID)).length === 1,
    })
    return hostA
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : String(error)
    throw new Error(`${message}\nhostA logs:\n${hostA.logs().join('\n')}`)
  }
}

const scenario: HandoffScenario = {
  name: 'a deferred tool discovered before a handoff stays callable after it',
  prompt: 'find the counting tool, then use it',
  knobs: KNOBS,
  start: startDiscovery,
  podRestart: 'survives',

  takeOverScripts({ sessionId }) {
    return {
      [sessionId]: [
        { calls: [{ callId: USE_CALL_ID, name: TOOL, input: {} }] },
        { text: 'host b finished' },
      ],
    }
  },

  async inFlight(ctx) {
    expect((await discoveriesOf(ctx)).flat()).toContain(TOOL)
    expect(await rowsOf(ctx, 'tool-result', SEARCH_CALL_ID)).toHaveLength(1)
    expect(await rowsOf(ctx, 'tool-dispatched', GATE_CALL_ID)).toHaveLength(1)
    if (podBootChanged(ctx)) return
    expect(await rowsOf(ctx, 'tool-result', USE_CALL_ID)).toHaveLength(0)
  },

  async release(ctx) {
    if (podBootChanged(ctx)) return
    await ctx.release('gate')
  },

  async settled(ctx) {
    await waitUntil({
      what: 'the discovered tool to be called after the handoff',
      check: async () => (await rowsOf(ctx, 'tool-result', USE_CALL_ID)).length === 1,
      timeoutMs: POD_EFFECT_WAIT_MS,
    })
    const [result] = await rowsOf(ctx, 'tool-result', USE_CALL_ID)
    const event = result?.event as { modelText?: string; error?: { message: string } } | undefined
    expect(event?.error).toBeUndefined()
    expect(event?.modelText ?? '').toContain(FIXTURE_ANSWER)
    expect(await rowsOf(ctx, 'tool-dispatched', USE_CALL_ID)).toHaveLength(1)
    expect((await discoveriesOf(ctx)).flat()).toContain(TOOL)
    const beforeSearch = await firstRequestOf({ ctx, host: 'host-a' })
    expect(beforeSearch.toolNames).toContain(TOOL_SEARCH_NAME)
    expect(beforeSearch.toolNames).not.toContain(TOOL)
    const afterTakeOver = await firstRequestOf({ ctx, host: 'host-b' })
    expect(afterTakeOver.toolNames).toContain(TOOL)
  },

  async runs(ctx) {
    return ctx.runCount('runs')
  },
}

describeHandoff(scenario)
