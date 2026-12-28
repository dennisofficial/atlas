import { afterEach, beforeEach, describe, expect, it } from 'bun:test'

import { ScriptedModel, type ScriptedModelStep } from '@dltech/atlas-agent/testing'
import { composeCommands } from '@dltech/atlas-commands'
import { ControlPlane } from '@dltech/atlas-control'
import { InMemoryControlStore } from '@dltech/atlas-control/testing'
import {
  createRecordEventSchema,
  ECloudSetting,
  EToolEffect,
  SchemaTool,
  TAKES_NO_PATHS,
  type RecordEvent,
  type ToolOutcome,
  type ToolRun,
} from '@dltech/atlas-core'
import { mcpClient } from '@dltech/atlas-plugin-mcp/client'
import { mcpControl } from '@dltech/atlas-plugin-mcp/control'
import { mcpCoreSlots, type McpCloudRow } from '@dltech/atlas-plugin-mcp/core'
import { mcpPod } from '@dltech/atlas-plugin-mcp/pod'
import {
  composePlugins,
  definePlugin,
  EMPTY_MCP_CONTROL,
  hostViewsOf,
  type PodSlot,
} from '@dltech/atlas-plugin-sdk'
import { z } from 'zod'

import { flushUntil, makeRig, seedSession, THREAD_ID } from './holder-rig'

const SERVER_URL = 'https://docs.test/mcp'

const addSchema = z.strictObject({ name: z.string() })

class AddMcpServerTool extends SchemaTool<typeof addSchema> {
  readonly name = 'add-mcp-server'
  readonly description = 'add an MCP server to the cloud config'
  readonly effect = EToolEffect.Write
  readonly inputSchema = addSchema
  override readonly pathFields = TAKES_NO_PATHS

  constructor(private readonly rows: McpCloudRow[]) {
    super()
  }

  override cloudSettingsChangedBy(): readonly ECloudSetting[] {
    return [ECloudSetting.McpServers]
  }

  protected override async run({ input }: ToolRun<typeof addSchema>): Promise<ToolOutcome> {
    this.rows.push({
      source: 'project',
      spec: { name: input.name, transport: { kind: 'http', url: SERVER_URL } },
    })
    return { ok: true, output: null, modelText: `added ${input.name}` }
  }
}

const json = (value: unknown): Response =>
  new Response(JSON.stringify(value), { headers: { 'content-type': 'application/json' } })

const answerOf = (body: { id?: unknown; method?: unknown }): Response => {
  if (body.method === 'initialize') {
    return json({
      jsonrpc: '2.0',
      id: body.id,
      result: { protocolVersion: '2025-06-18', capabilities: {}, serverInfo: { name: 'docs' } },
    })
  }
  if (body.method === 'tools/list') {
    const tools = [
      { name: 'search', description: 'search the docs', inputSchema: { type: 'object' } },
    ]
    return json({ jsonrpc: '2.0', id: body.id, result: { tools } })
  }
  if (body.method === 'tools/call') {
    return json({
      jsonrpc: '2.0',
      id: body.id,
      result: { content: [{ type: 'text', text: 'found it' }] },
    })
  }
  if (body.id !== undefined) {
    return json({
      jsonrpc: '2.0',
      id: body.id,
      error: { code: -32601, message: 'Method not found' },
    })
  }
  return new Response(null, { status: 202 })
}

const fakeServer = (): (() => void) => {
  const original = globalThis.fetch
  globalThis.fetch = (async (_input: string | URL | Request, init?: RequestInit) => {
    if (init?.method === 'DELETE') return new Response(null, { status: 200 })
    const body = typeof init?.body === 'string' ? JSON.parse(init.body) : {}
    return answerOf(body)
  }) as typeof globalThis.fetch
  return () => {
    globalThis.fetch = original
  }
}

const withSignIn = (slot: PodSlot): PodSlot => ({
  ...slot,
  tools: (ctx) =>
    slot.tools?.({
      ...ctx,
      control: {
        ...ctx.control,
        mcp: {
          ...EMPTY_MCP_CONTROL,
          begin: async ({ name }) => ({ ok: true, url: `https://sign-in.test/${name}` }),
        },
      },
    }) ?? [],
})

const sessionRig = async (script: ScriptedModelStep[]) => {
  const rows: McpCloudRow[] = []
  const plugin = definePlugin({
    name: 'mcp',
    ...mcpCoreSlots,
    pod: withSignIn(mcpPod({ config: { read: async () => ({ rows, rejections: [] }) } })),
    control: mcpControl,
    client: mcpClient,
    transport: 'stream',
  })
  const composed = composePlugins([plugin])
  const store = new InMemoryControlStore()
  const rig = await makeRig({
    store,
    plane: new ControlPlane({
      store,
      eventSchema: createRecordEventSchema({ pluginBodies: composed.eventBodies }),
      pluginViews: composed.views,
    }),
    script,
    plugins: composed,
    hostTools: [new AddMcpServerTool(rows)],
    commands: composeCommands(composed.commands),
    podCommands: [composed.pod.commands],
    pluginViews: hostViewsOf({ hostViews: composed.hostViews, resources: composed.pod.resources }),
    model: () => new ScriptedModel(script),
  })
  await seedSession(rig)
  await rig.holder.start()
  return rig
}

type Rig = Awaited<ReturnType<typeof sessionRig>>

const eventsOf = async (rig: Rig): Promise<RecordEvent[]> =>
  (await rig.plane.readEvents({ threadId: THREAD_ID, afterSeq: 0, limit: 500, visible: false }))
    .events

const resultsOf = async (rig: Rig): Promise<Map<string, unknown>> =>
  new Map(
    (await eventsOf(rig)).flatMap((event) =>
      event.type === 'tool-result' ? [[event.callId, event] as const] : [],
    ),
  )

const SCRIPT: ScriptedModelStep[] = [
  { calls: [{ callId: 'add', name: 'add-mcp-server', input: { name: 'docs' } }] },
  {
    calls: [
      { callId: 'sign-in', name: 'operator_mcp_sign_in', input: { name: 'docs' } },
      { callId: 'search', name: 'tool_search', input: { query: 'docs' } },
    ],
  },
  { calls: [{ callId: 'use', name: 'mcp__docs__search', input: {} }] },
  { text: 'done' },
]

describe('an MCP server added during a turn', () => {
  let restore: () => void = () => undefined

  beforeEach(() => {
    restore = fakeServer()
  })

  afterEach(() => {
    restore()
  })

  it('takes a sign-in, shows its tools and runs them in that same turn', async () => {
    const rig = await sessionRig([...SCRIPT])

    await rig.post('add the docs server and use it')
    await rig.wake()
    await flushUntil({
      attempts: 200,
      check: async () => (await eventsOf(rig)).some((event) => event.type === 'turn-ended'),
    })

    const results = await resultsOf(rig)
    expect(results.get('sign-in')).toMatchObject({
      output: { name: 'docs', url: 'https://sign-in.test/docs' },
    })
    expect(results.get('search')).toMatchObject({
      modelText: expect.stringContaining('mcp__docs__search'),
    })
    expect(results.get('use')).toMatchObject({ modelText: expect.stringContaining('found it') })
    const turns = (await eventsOf(rig)).filter((event) => event.type === 'turn-started')
    expect(turns).toHaveLength(1)
  })
})
