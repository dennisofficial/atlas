import { afterEach, beforeEach, describe, expect, it } from 'bun:test'

import { ScriptedModel, type ScriptedModelStep } from '@dltech/atlas-agent/testing'
import { composeCommands } from '@dltech/atlas-commands'
import { ControlPlane } from '@dltech/atlas-control'
import { InMemoryControlStore } from '@dltech/atlas-control/testing'
import {
  createRecordEventSchema,
  ECloudSetting,
  EToolEffect,
  INBOX_KIND_EVENT,
  inboxEventPayloadOf,
  SchemaTool,
  TAKES_NO_PATHS,
  toCallId,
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
  EMcpToken,
  EMPTY_MCP_CONTROL,
  hostViewsOf,
  type McpToken,
} from '@dltech/atlas-plugin-sdk'
import { z } from 'zod'

import { flushUntil, makeRig, SESSION, seedSession, THREAD_ID } from './holder-rig'

const SERVER_URL = 'https://docs.test/mcp'

const TOKEN_DELAY_MS = 30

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

const parkSchema = z.strictObject({})

class ParkTool extends SchemaTool<typeof parkSchema> {
  readonly name = 'park'
  readonly description = 'wait until the operator is done'
  readonly effect = EToolEffect.Write
  readonly inputSchema = parkSchema
  override readonly pathFields = TAKES_NO_PATHS
  entered = false
  private release: () => void = () => undefined
  private readonly gate = new Promise<void>((resolve) => {
    this.release = resolve
  })

  open(): void {
    this.release()
  }

  protected override async run(): Promise<ToolOutcome> {
    this.entered = true
    await this.gate
    return { ok: true, output: null, modelText: 'operator is done' }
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

const hasAuthorization = (init: RequestInit | undefined): boolean => {
  const headers = new Headers(init?.headers)
  return headers.has('authorization')
}

const fakeServer = (): (() => void) => {
  const original = globalThis.fetch
  globalThis.fetch = (async (_input: string | URL | Request, init?: RequestInit) => {
    if (init?.method === 'DELETE') return new Response(null, { status: 200 })
    if (!hasAuthorization(init)) return new Response(null, { status: 401 })
    const body = typeof init?.body === 'string' ? JSON.parse(init.body) : {}
    return answerOf(body)
  }) as typeof globalThis.fetch
  return () => {
    globalThis.fetch = original
  }
}

const sessionRig = async (script: ScriptedModelStep[]) => {
  const rows: McpCloudRow[] = []
  const park = new ParkTool()
  const grant = { approved: false }
  const token = async (): Promise<McpToken> => {
    await new Promise((resolve) => setTimeout(resolve, TOKEN_DELAY_MS))
    return grant.approved
      ? { kind: EMcpToken.Granted, accessToken: 'token-1' }
      : { kind: EMcpToken.SignIn }
  }
  const plugin = definePlugin({
    name: 'mcp',
    ...mcpCoreSlots,
    pod: mcpPod({ config: { read: async () => ({ rows, rejections: [] }) } }),
    control: mcpControl,
    client: mcpClient,
    transport: 'stream',
  })
  const composed = composePlugins([plugin])
  const store = new InMemoryControlStore()
  const model = new ScriptedModel(script)
  const rig = await makeRig({
    store,
    plane: new ControlPlane({
      store,
      eventSchema: createRecordEventSchema({ pluginBodies: composed.eventBodies }),
      pluginViews: composed.views,
    }),
    script,
    plugins: composed,
    hostTools: [new AddMcpServerTool(rows), park],
    commands: composeCommands(composed.commands),
    podCommands: [composed.pod.commands],
    pluginViews: hostViewsOf({ hostViews: composed.hostViews, resources: composed.pod.resources }),
    model: () => model,
    mcp: () => ({
      ...EMPTY_MCP_CONTROL,
      token,
      begin: async ({ name }) => ({ ok: true, url: `https://sign-in.test/${name}` }),
    }),
  })
  await seedSession(rig)
  await rig.holder.start()
  const approve = (): void => {
    grant.approved = true
    rig.bus.cloudChanged({ sessionId: SESSION, settings: [ECloudSetting.McpServers] })
  }
  return { rig, park, model, approve }
}

type Rig = Awaited<ReturnType<typeof sessionRig>>['rig']

const eventsOf = async (rig: Rig): Promise<RecordEvent[]> =>
  (await rig.plane.readEvents({ threadId: THREAD_ID, afterSeq: 0, limit: 500, visible: false }))
    .events

const ended = async (rig: Rig): Promise<boolean> =>
  (await eventsOf(rig)).some((event) => event.type === 'turn-ended')

const countOf = async (rig: Rig, type: RecordEvent['type']): Promise<number> =>
  (await eventsOf(rig)).filter((event) => event.type === type).length

const requestText = (model: ScriptedModel): string =>
  model.requests
    .flatMap((request) =>
      request.assembled.messages.flatMap((entry) =>
        entry.message.role === 'tool'
          ? []
          : entry.message.content.flatMap((part) => (part.type === 'text' ? [part.text] : [])),
      ),
    )
    .join('\n')

describe('an MCP sign-in approved while the session is held', () => {
  let restore: () => void = () => undefined

  beforeEach(() => {
    restore = fakeServer()
  })

  afterEach(() => {
    restore()
  })

  it('shows the server tools to a turn that was parked when the grant arrived', async () => {
    const { rig, park, approve } = await sessionRig([
      { calls: [{ callId: 'add', name: 'add-mcp-server', input: { name: 'docs' } }] },
      { calls: [{ callId: 'sign-in', name: 'operator_mcp_sign_in', input: { name: 'docs' } }] },
      { calls: [{ callId: 'park', name: 'park', input: {} }] },
      { calls: [{ callId: 'search', name: 'tool_search', input: { query: 'docs' } }] },
      { calls: [{ callId: 'use', name: 'mcp__docs__search', input: {} }] },
      { text: 'done' },
    ])

    await rig.post('connect the docs server')
    await rig.wake()
    await flushUntil({ attempts: 200, check: () => park.entered })
    approve()
    park.open()
    await flushUntil({ attempts: 300, check: () => ended(rig) })

    const results = new Map(
      (await eventsOf(rig)).flatMap((event) =>
        event.type === 'tool-result' ? [[event.callId, event] as const] : [],
      ),
    )
    expect(results.get(toCallId('search'))).toMatchObject({
      modelText: expect.stringContaining('mcp__docs__search'),
    })
    expect(results.get(toCallId('use'))).toMatchObject({
      modelText: expect.stringContaining('found it'),
    })
    expect(await countOf(rig, 'turn-started')).toBe(1)
  })

  it('wakes an idle session that started the sign-in and hands it the notice', async () => {
    const { rig, model, approve } = await sessionRig([
      { calls: [{ callId: 'add', name: 'add-mcp-server', input: { name: 'docs' } }] },
      { calls: [{ callId: 'sign-in', name: 'operator_mcp_sign_in', input: { name: 'docs' } }] },
      { text: 'waiting for the operator to approve' },
      { calls: [{ callId: 'search', name: 'tool_search', input: { query: 'docs' } }] },
      { calls: [{ callId: 'use', name: 'mcp__docs__search', input: {} }] },
      { text: 'signed in and used the tool' },
    ])

    rig.bus.deliverPanelHold({ sessionId: SESSION, ttlMs: 60_000 })
    await rig.post('connect the docs server')
    await rig.wake()
    await flushUntil({ attempts: 300, check: () => ended(rig) })
    await rig.flush()
    expect(rig.holder.heldIds()).toEqual([SESSION])
    expect(await countOf(rig, 'mcp-sign-in-resolved')).toBe(0)

    approve()
    await rig.plane.post({
      sessionId: SESSION,
      kind: INBOX_KIND_EVENT,
      payload: inboxEventPayloadOf({ event: { type: 'mcp-sign-in-granted', server: 'docs' } }),
    })
    await rig.wake()
    await flushUntil({
      attempts: 300,
      check: async () => (await countOf(rig, 'turn-started')) === 2,
    })
    await flushUntil({
      attempts: 300,
      check: async () =>
        (await eventsOf(rig)).some(
          (event) => event.type === 'tool-result' && event.callId === toCallId('use'),
        ),
    })

    expect(await countOf(rig, 'mcp-sign-in-resolved')).toBe(1)
    expect(requestText(model)).toContain(
      "The operator signed in to the 'docs' MCP server. Its tools are ready.",
    )
    const results = new Map(
      (await eventsOf(rig)).flatMap((event) =>
        event.type === 'tool-result' ? [[event.callId, event] as const] : [],
      ),
    )
    expect(results.get(toCallId('use'))).toMatchObject({
      modelText: expect.stringContaining('found it'),
    })
  })

  it('ignores a grant for a session this host does not hold', async () => {
    const { rig } = await sessionRig([{ text: 'hello' }])

    rig.bus.cloudChanged({ sessionId: 'someone-else', settings: [ECloudSetting.McpServers] })

    expect(await countOf(rig, 'turn-started')).toBe(0)
  })
})
