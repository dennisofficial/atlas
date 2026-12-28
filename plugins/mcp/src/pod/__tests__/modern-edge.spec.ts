import type { PodMcpControl } from '@dltech/atlas-plugin-sdk'
import { EMcpToken, EMPTY_MCP_CONTROL, type McpToken } from '@dltech/atlas-plugin-sdk'
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'bun:test'
import { McpServer, createMcpHandler } from '@modelcontextprotocol/server'
import { InMemoryTaskStore, TasksExtension } from '@modelcontextprotocol/server/ext/tasks'
import * as z from 'zod'

import type { McpCloudRow } from '../../core'
import { modernCallOf } from '..'
import { McpUnavailableError, McpUnauthorizedError } from '../types'
import { mcpPod } from '..'
import { MCP_PROBE_TIMEOUT_MS } from '../connect-modern'
import { MCP_TOOLS } from '../resources'
import { EMcpServerStatus } from '../snapshot'
import { invocation } from './rig'
import { fakeDaemon, loadTools, recordingRig, snapshotEventOf } from './support'
import { wireProxyOf, type WireProxy } from './wire'

const store = new InMemoryTaskStore()

const handler = createMcpHandler(
  () => {
    const tasks = new TasksExtension(store, { defaultPollIntervalMs: 100 })
    const server = new McpServer(
      { name: 'edge-test', version: '1' },
      { extensions: [tasks], instructions: 'ask for the index' },
    )
    server.registerTool('echo', { inputSchema: z.object({}) }, async () => ({
      content: [{ type: 'text', text: 'spoken' }],
    }))
    server.registerTool('work', { inputSchema: z.object({}) }, async (_args, ctx) => {
      return await tasks.create(ctx, { ttlMs: 3_600_000 })
    })
    return server
  },
  { legacy: 'reject' },
)

let upstream: ReturnType<typeof Bun.serve>
let upstreamUrl = ''
let wire: WireProxy | undefined

beforeAll(() => {
  upstream = Bun.serve({
    hostname: '127.0.0.1',
    port: 0,
    fetch: (request: Request) => handler.fetch(request),
  })
  upstreamUrl = `http://127.0.0.1:${upstream.port}/mcp`
})

afterAll(async () => {
  store.close()
  await wire?.stop()
  await upstream.stop(true)
})

afterEach(() => {
  vi.useRealTimers()
})

const QUIET_TURNS = 200

const quietTurns = async (): Promise<void> => {
  for (let turn = 0; turn < QUIET_TURNS; turn += 1) {
    await new Promise((resolve) => setImmediate(resolve))
  }
}

const granted = async (): Promise<McpToken> => ({
  kind: EMcpToken.Granted,
  accessToken: 'granted-token',
})

const rowsOf = (accessToken?: string): readonly McpCloudRow[] => [
  {
    source: 'user',
    spec: { name: 'edge', transport: { kind: 'http', url: upstreamUrl } },
    ...(accessToken === undefined ? {} : { accessToken }),
  },
]

describe('a modern server in the tools snapshot', () => {
  it('keeps the identity, instructions and icon a legacy server records', async () => {
    const asked: Parameters<PodMcpControl['icon']>[0][] = []
    const mcp: PodMcpControl = {
      ...EMPTY_MCP_CONTROL,
      icon: async (args) => {
        asked.push(args)
        return { light: 'https://api.example/v1/mcp-icons/edge.png' }
      },
    }
    const { snapshot } = await loadTools({
      daemon: fakeDaemon(),
      rows: rowsOf(),
      mcp,
      connectTimeoutMs: 5_000,
    })

    const row = snapshot.servers[0]
    expect(row).toMatchObject({
      name: 'edge',
      transportKind: 'http',
      status: 'connected',
      protocol: 'modern',
      instructions: 'ask for the index',
      serverInfo: { name: 'edge-test' },
      icon: { light: 'https://api.example/v1/mcp-icons/edge.png' },
    })
    expect(row?.tools.map((tool) => tool.name).sort()).toEqual(['echo', 'work'])
    expect(row?.discover).toBeDefined()
    expect(asked[0]?.serverInfo).toEqual({ name: 'edge-test' })
  })
})

describe('a modern call and the token it uses', () => {
  it('sends the entry access token first and asks for another only after a refusal', async () => {
    wire = wireProxyOf(() => upstreamUrl)
    let askCount = 0
    const mcp: PodMcpControl = {
      ...EMPTY_MCP_CONTROL,
      token: async () => {
        askCount += 1
        return await granted()
      },
    }
    const daemon = fakeDaemon()
    const loaded = await loadTools({
      daemon,
      rows: [
        {
          source: 'user',
          spec: { name: 'edge', transport: { kind: 'http', url: wire.url } },
          accessToken: 'entry-token',
        },
      ],
      mcp,
      connectTimeoutMs: 5_000,
    })
    askCount = 0
    const pod = mcpPod({
      config: { read: async () => ({ rows: rowsOf('entry-token'), rejections: [] }) },
    })
    const { ctx } = recordingRig(daemon, {
      mcp,
      records: [snapshotEventOf({ resource: MCP_TOOLS, value: loaded.snapshot })],
    })
    const tool = (pod.tools?.(ctx) ?? []).find((entry) => entry.name === 'mcp__edge__echo')
    if (tool === undefined) throw new Error('the modern tool was not bridged')

    const outcome = await tool.invoke(invocation({}))

    expect(outcome.ok).toBe(true)
    expect(askCount).toBe(0)
    expect(wire.requests.length).toBeGreaterThan(0)
    expect(
      wire.requests.every((request) => request.headers['authorization'] === 'Bearer entry-token'),
    ).toBe(true)
  })

  it('says the server is unavailable with the reason the token gave, as the legacy client does', async () => {
    const unavailable = async (): Promise<McpToken> => ({
      kind: EMcpToken.Unavailable,
      reason: 'the grant refresh failed',
    })

    const rejected = modernCallOf({
      server: 'edge',
      url: upstreamUrl,
      headers: undefined,
      token: unavailable,
      discover: undefined,
      tool: 'echo',
      input: {},
    })

    await expect(rejected).rejects.toBeInstanceOf(McpUnavailableError)
    await expect(rejected).rejects.toThrow('the grant refresh failed')
  })

  it('maps a server that keeps refusing the token to a sign-in, not a transport failure', async () => {
    const refusing = Bun.serve({
      hostname: '127.0.0.1',
      port: 0,
      fetch: () => new Response('no', { status: 401 }),
    })
    try {
      const rejected = modernCallOf({
        server: 'edge',
        url: `http://127.0.0.1:${refusing.port}/mcp`,
        headers: undefined,
        token: granted,
        discover: undefined,
        tool: 'echo',
        input: {},
      })
      await expect(rejected).rejects.toBeInstanceOf(McpUnauthorizedError)
    } finally {
      await refusing.stop(true)
    }
  })

  it('asks the token source again once after a 401', async () => {
    const tokens: string[] = []
    let served = 0
    const rotating = Bun.serve({
      hostname: '127.0.0.1',
      port: 0,
      fetch: (request: Request) => {
        const seen = request.headers.get('authorization')
        if (seen === 'Bearer fresh') return handler.fetch(request)
        served += 1
        return new Response('expired', { status: 401 })
      },
    })
    try {
      const source = async (): Promise<McpToken> => {
        const token = tokens.length === 0 ? 'stale' : 'fresh'
        tokens.push(token)
        return { kind: EMcpToken.Granted, accessToken: token }
      }
      const called = await modernCallOf({
        server: 'edge',
        url: `http://127.0.0.1:${rotating.port}/mcp`,
        headers: undefined,
        token: source,
        discover: undefined,
        tool: 'echo',
        input: {},
      })
      expect(called.kind).toBe('result')
      expect(served).toBe(1)
      expect(tokens.length).toBeLessThanOrEqual(2)
    } finally {
      await rotating.stop(true)
    }
  })
})

describe('the modern probe', () => {
  it('stops a silent probe at its cap, then loads the legacy server at once', async () => {
    vi.useFakeTimers()
    const probed = Promise.withResolvers<void>()
    const asked: unknown[] = []
    const silentProbe = Bun.serve({
      hostname: '127.0.0.1',
      port: 0,
      fetch: async (request: Request) => {
        const body = JSON.parse(await request.text()) as Record<string, unknown>
        const method = body['method']
        asked.push(method)
        const answer = (result: unknown): Response =>
          Response.json({ jsonrpc: '2.0', id: body['id'], result })
        if (method === 'server/discover') {
          probed.resolve()
          return await new Promise<Response>(() => {})
        }
        if (method === 'initialize')
          return answer({
            protocolVersion: '2025-06-18',
            capabilities: {},
            serverInfo: { name: 'slow-probe' },
          })
        if (method === 'tools/list')
          return answer({ tools: [{ name: 'echo', inputSchema: { type: 'object' } }] })
        return new Response(null, { status: 202 })
      },
    })
    try {
      const loading = loadTools({
        daemon: fakeDaemon(),
        rows: [
          {
            source: 'user',
            spec: {
              name: 'edge',
              transport: { kind: 'http', url: `http://127.0.0.1:${silentProbe.port}/mcp` },
            },
          },
        ],
        connectTimeoutMs: 3 * MCP_PROBE_TIMEOUT_MS,
      })
      await probed.promise

      vi.advanceTimersByTime(MCP_PROBE_TIMEOUT_MS - 1)
      await quietTurns()
      expect(asked).toEqual(['server/discover'])

      vi.advanceTimersByTime(1)
      const { snapshot } = await loading
      expect(snapshot.servers[0]?.status).toBe(EMcpServerStatus.Connected)
      expect(snapshot.servers[0]?.protocol).toBeUndefined()
    } finally {
      await silentProbe.stop(true)
    }
  })
})
