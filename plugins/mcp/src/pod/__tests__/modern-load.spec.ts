import { EMcpToken, EMPTY_MCP_CONTROL } from '@dltech/atlas-plugin-sdk'
import { describe, expect, it } from 'bun:test'

import { modernServerOf } from '..'
import { fakeDaemon, loadTools } from './support'

const ICON = { light: 'https://api.example/v1/mcp-icons/edge.png' }

const pageOf = (args: { name: string; nextCursor?: string }) => ({
  resultType: 'complete',
  ttlMs: 0,
  cacheScope: 'private',
  tools: [{ name: args.name, inputSchema: { type: 'object' } }],
  ...(args.nextCursor === undefined ? {} : { nextCursor: args.nextCursor }),
})

const DISCOVERED = {
  supportedVersions: ['2026-07-28'],
  capabilities: { tools: { listChanged: true } },
  resultType: 'complete',
  ttlMs: 0,
  cacheScope: 'private',
  _meta: { 'io.modelcontextprotocol/serverInfo': { name: 'paged', version: '1' } },
}

type Asked = { id: unknown; method?: string; params?: { cursor?: string } }

const pagedResultOf = (body: Asked): unknown => {
  if (body.method === 'server/discover') return DISCOVERED
  if (body.method !== 'tools/list') return undefined
  return body.params?.cursor === undefined
    ? pageOf({ name: 'a', nextCursor: 'p2' })
    : pageOf({ name: 'b' })
}

describe('loading a modern server', () => {
  it('lists every page of its tools, as a legacy client does', async () => {
    const paged = Bun.serve({
      hostname: '127.0.0.1',
      port: 0,
      fetch: async (request: Request) => {
        const body = JSON.parse(await request.text()) as Asked
        const result = pagedResultOf(body)
        return result === undefined
          ? new Response(null, { status: 202 })
          : Response.json({ jsonrpc: '2.0', id: body.id, result })
      },
    })
    try {
      const server = await modernServerOf({
        server: 'paged',
        url: `http://127.0.0.1:${paged.port}/mcp`,
        headers: undefined,
        token: async () => ({ kind: EMcpToken.Granted, accessToken: 'granted-token' }),
      })
      expect(server.tools.map((tool) => tool.name)).toEqual(['a', 'b'])
    } finally {
      await paged.stop(true)
    }
  })

  it('keeps the icon of a server that asks for a sign-in', async () => {
    const refusing = Bun.serve({
      hostname: '127.0.0.1',
      port: 0,
      fetch: () => new Response('no', { status: 401 }),
    })
    const url = `http://127.0.0.1:${refusing.port}/mcp`
    try {
      const { snapshot } = await loadTools({
        daemon: fakeDaemon(),
        rows: [{ source: 'user', spec: { name: 'edge', transport: { kind: 'http', url } } }],
        mcp: { ...EMPTY_MCP_CONTROL, icon: async () => ICON },
        connectTimeoutMs: 5_000,
      })
      expect(snapshot.servers[0]).toMatchObject({
        status: 'needs-auth',
        transportKind: 'http',
        icon: ICON,
      })
    } finally {
      await refusing.stop(true)
    }
  })
})
