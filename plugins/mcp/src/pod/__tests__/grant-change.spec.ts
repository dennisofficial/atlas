import { EDefinitionOrigin } from '@dltech/atlas-core'
import { EMcpToken, EMPTY_MCP_CONTROL, type McpToken } from '@dltech/atlas-plugin-sdk'
import { afterEach, beforeEach, describe, expect, it } from 'bun:test'

import type { LoadedMcpEntry } from '../../core'
import { McpClients } from '../clients'
import { recordingRig } from './recording'
import { fakeDaemon } from './support'

const SERVER_URL = 'https://mcp.test/mcp'

const ACCOUNTS: Readonly<Record<string, string>> = {
  'Bearer free-token': 'free account',
  'Bearer pro-token': 'pro account',
}

type Captured = { method: string; authorization: string | undefined; rpc: unknown }

const json = (value: unknown): Response =>
  new Response(JSON.stringify(value), { headers: { 'content-type': 'application/json' } })

const answerOf = (request: Captured, body: Record<string, unknown>): Response => {
  if (request.method === 'DELETE') return new Response(null, { status: 200 })
  const account = ACCOUNTS[request.authorization ?? '']
  if (account === undefined) return new Response('no', { status: 401 })
  const id = body['id']
  if (body['method'] === 'initialize') {
    const response = json({
      jsonrpc: '2.0',
      id,
      result: { protocolVersion: '2025-06-18', capabilities: {} },
    })
    response.headers.set('mcp-session-id', `session-of-${account}`)
    return response
  }
  if (body['method'] === 'tools/list') return json({ jsonrpc: '2.0', id, result: { tools: [] } })
  if (body['method'] === 'tools/call')
    return json({ jsonrpc: '2.0', id, result: { content: [{ type: 'text', text: account }] } })
  return new Response(null, { status: 202 })
}

let requests: Captured[] = []
const original = globalThis.fetch

beforeEach(() => {
  requests = []
  globalThis.fetch = (async (_input: string | URL | Request, init?: RequestInit) => {
    const headers = new Headers(init?.headers)
    const body =
      typeof init?.body === 'string' ? (JSON.parse(init.body) as Record<string, unknown>) : {}
    const request: Captured = {
      method: init?.method ?? 'GET',
      authorization: headers.get('authorization') ?? undefined,
      rpc: body['method'],
    }
    requests.push(request)
    return answerOf(request, body)
  }) as typeof globalThis.fetch
})

afterEach(() => {
  globalThis.fetch = original
})

const entryOf = (accessToken?: string): LoadedMcpEntry => ({
  name: 'mobbin',
  origin: EDefinitionOrigin.Project,
  definedIn: 'the cloud',
  transport: { kind: 'http', url: SERVER_URL },
  ...(accessToken === undefined ? {} : { accessToken }),
})

const ctxOf = (token: () => McpToken) =>
  recordingRig(fakeDaemon(), { mcp: { ...EMPTY_MCP_CONTROL, token: async () => token() } }).ctx

const whoAmI = async (args: {
  clients: McpClients
  ctx: ReturnType<typeof ctxOf>
  entry: LoadedMcpEntry
}): Promise<unknown> => {
  const client = await args.clients.clientFor(async () => args.entry, args.ctx)
  const result = await client.callTool({ name: 'whoami', input: null })
  return result.content
}

const textOf = (text: string) => [{ type: 'text', text }]

describe('a live tool call after the operator signs in again', () => {
  it('uses the new grant once the server row carries a different access token', async () => {
    const clients = new McpClients({ timeoutMs: 1_000 })
    const ctx = ctxOf(() => ({ kind: EMcpToken.SignIn }))

    expect(await whoAmI({ clients, ctx, entry: entryOf('free-token') })).toEqual(
      textOf('free account'),
    )
    expect(await whoAmI({ clients, ctx, entry: entryOf('pro-token') })).toEqual(
      textOf('pro account'),
    )
  })

  it('uses the new grant after the server is removed and added again under the same name', async () => {
    const clients = new McpClients({ timeoutMs: 1_000 })
    let current: McpToken = { kind: EMcpToken.SignIn }
    const ctx = ctxOf(() => current)

    expect(await whoAmI({ clients, ctx, entry: entryOf('free-token') })).toEqual(
      textOf('free account'),
    )
    current = { kind: EMcpToken.Granted, accessToken: 'pro-token' }
    expect(await whoAmI({ clients, ctx, entry: entryOf() })).toEqual(textOf('pro account'))
  })

  it('closes the session of the replaced grant', async () => {
    const clients = new McpClients({ timeoutMs: 1_000 })
    const ctx = ctxOf(() => ({ kind: EMcpToken.SignIn }))

    await whoAmI({ clients, ctx, entry: entryOf('free-token') })
    await whoAmI({ clients, ctx, entry: entryOf('pro-token') })

    expect(
      requests.filter((request) => request.method === 'DELETE').map((r) => r.authorization),
    ).toEqual(['Bearer free-token'])
    expect(requests.filter((request) => request.rpc === 'initialize')).toHaveLength(2)
  })

  it('keeps one connection while the grant stays the same', async () => {
    const clients = new McpClients({ timeoutMs: 1_000 })
    const ctx = ctxOf(() => ({ kind: EMcpToken.SignIn }))

    await whoAmI({ clients, ctx, entry: entryOf('free-token') })
    await whoAmI({ clients, ctx, entry: entryOf('free-token') })

    expect(requests.filter((request) => request.rpc === 'initialize')).toHaveLength(1)
  })
})
