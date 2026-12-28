import { EDefinitionOrigin } from '@dltech/atlas-core'
import { EMcpToken, EMPTY_MCP_CONTROL, type PodResource } from '@dltech/atlas-plugin-sdk'
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'bun:test'

import type { McpCloudRow } from '../../core'
import { McpBridgeTool } from '../bridge-tool'
import { McpClients } from '../clients'
import { MCP_TOOLS, mcpToolsResource } from '../resources'
import { McpSignInBook } from '../sign-in-book'
import { EMcpServerStatus, type McpToolsSnapshot } from '../snapshot'
import { bridgeToolsOf } from '../tools-of'
import { recordingRig, snapshotEventOf } from './recording'
import { invocation } from './rig'
import { fakeDaemon } from './support'

const SERVER_URL = 'https://mcp.test/mcp'

const ROWS: readonly McpCloudRow[] = [
  { source: 'user', spec: { name: 'posthog', transport: { kind: 'http', url: SERVER_URL } } },
]

const MCP = {
  ...EMPTY_MCP_CONTROL,
  token: async () => ({ kind: EMcpToken.Granted, accessToken: 'token-1' }) as const,
}

const TOOLS = [
  { name: 'query', description: 'Run a query.', inputSchema: { type: 'object' } },
  { name: 'insights', description: 'List insights.', inputSchema: { type: 'object' } },
]

const json = (value: unknown): Response =>
  new Response(JSON.stringify(value), { headers: { 'content-type': 'application/json' } })

const healthy = (body: Record<string, unknown>): Response => {
  if (body['method'] === 'initialize')
    return json({
      jsonrpc: '2.0',
      id: body['id'],
      result: { protocolVersion: '2025-06-18', capabilities: {}, serverInfo: { name: 's' } },
    })
  if (body['method'] === 'tools/list')
    return json({ jsonrpc: '2.0', id: body['id'], result: { tools: TOOLS } })
  return new Response(null, { status: 202 })
}

enum EServer {
  Healthy = 'healthy',
  Down = 'down',
  SignedOut = 'signed-out',
}

const original = globalThis.fetch
let server = EServer.Healthy

beforeAll(() => {
  globalThis.fetch = (async (_input: string | URL | Request, init?: RequestInit) => {
    if (init?.method === 'DELETE') return new Response(null, { status: 200 })
    if (server === EServer.Down) return new Response('busy', { status: 503 })
    if (server === EServer.SignedOut) return new Response('no', { status: 401 })
    const body = typeof init?.body === 'string' ? JSON.parse(init.body) : {}
    return healthy(body as Record<string, unknown>)
  }) as typeof globalThis.fetch
})

afterEach(() => {
  server = EServer.Healthy
})

afterAll(() => {
  globalThis.fetch = original
})

const resourceOf = (): PodResource<McpToolsSnapshot> =>
  mcpToolsResource({
    config: { read: async () => ({ rows: ROWS, rejections: [] }) },
    connectTimeoutMs: 200,
    signIns: new McpSignInBook(),
  })

const reloadsOf = async (states: readonly EServer[]): Promise<McpToolsSnapshot[]> => {
  const daemon = fakeDaemon()
  const resource = resourceOf()
  const snapshots: McpToolsSnapshot[] = []
  for (const state of states) {
    server = state
    const records = snapshots.map((value, index) =>
      snapshotEventOf({ resource: MCP_TOOLS, value, seq: index + 1 }),
    )
    const { ctx } = recordingRig(daemon, { records, mcp: MCP })
    snapshots.push(await resource.load({ ctx, directory: '/repo' }))
  }
  return snapshots
}

const declarationsOf = (snapshot: McpToolsSnapshot | undefined): string =>
  JSON.stringify(
    bridgeToolsOf({
      snapshot,
      call: async () => ({ kind: 'result', result: { content: [] } }),
    }).map((tool) => ({
      name: tool.name,
      description: tool.description,
      schema: tool instanceof McpBridgeTool ? tool.jsonSchema : null,
    })),
  )

describe('a server that drops and comes back', () => {
  it('keeps the declarations byte-identical through the outage', async () => {
    const [before, during, after] = await reloadsOf([
      EServer.Healthy,
      EServer.Down,
      EServer.Healthy,
    ])

    expect(declarationsOf(before)).toContain('mcp__posthog__insights')
    expect(declarationsOf(during)).toBe(declarationsOf(before))
    expect(declarationsOf(after)).toBe(declarationsOf(before))
    expect(during?.servers[0]?.retry).toBe(true)
    expect(after).toEqual(before)
  })

  it('stays declared across repeated failed reloads', async () => {
    const snapshots = await reloadsOf([EServer.Healthy, EServer.Down, EServer.Down])
    const last = snapshots[2]
    if (last === undefined) throw new Error('the third reload recorded nothing')

    expect(declarationsOf(last)).toBe(declarationsOf(snapshots[0]))
    expect(resourceOf().stale?.(last)).toBe(true)
  })

  it('drops the tools on a real sign-out', async () => {
    const [, signedOut] = await reloadsOf([EServer.Healthy, EServer.SignedOut])

    expect(signedOut?.servers[0]?.status).toBe(EMcpServerStatus.NeedsAuth)
    expect(declarationsOf(signedOut)).toBe('[]')
  })

  it('does not invent tools for a server that never connected', async () => {
    const [failed] = await reloadsOf([EServer.Down])

    expect(failed?.servers[0]?.status).toBe(EMcpServerStatus.Failed)
    expect(declarationsOf(failed)).toBe('[]')
  })
})

describe('a call during the outage', () => {
  it('answers with a clear retryable error', async () => {
    server = EServer.Down
    const { ctx } = recordingRig(fakeDaemon(), { mcp: MCP })
    const clients = new McpClients({ timeoutMs: 200 })
    const tool = new McpBridgeTool({
      server: 'posthog',
      info: { name: 'query', inputSchema: { type: 'object' } },
      caller: () => ({
        name: 'posthog',
        call: async (call) => {
          const client = await clients.clientFor(
            async () => ({
              name: 'posthog',
              origin: EDefinitionOrigin.User,
              definedIn: 'the cloud',
              transport: { kind: 'http', url: SERVER_URL },
            }),
            ctx,
          )
          return {
            kind: 'result' as const,
            result: await client.callTool({ name: call.tool, input: call.input }),
          }
        },
      }),
    })

    const outcome = await tool.invoke(invocation({}))

    expect(outcome).toEqual({
      ok: false,
      reason:
        "the 'posthog' MCP server is unreachable right now, so the call did not run: the 'posthog' MCP server answered 503. Retry shortly",
    })
  })
})
