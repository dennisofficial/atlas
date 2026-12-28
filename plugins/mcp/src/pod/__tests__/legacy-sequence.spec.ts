import { describe, expect, it } from 'bun:test'

import type { McpCloudRow } from '../../core'
import { mcpPod } from '..'
import { MCP_TOOLS } from '../resources'
import { invocation } from './rig'
import { fakeDaemon, loadTools, recordingRig, snapshotEventOf } from './support'

const SERVER_URL = 'https://mcp.test/mcp'

type Captured = { method: string; headers: Record<string, string>; body: Record<string, unknown> }

const json = (value: unknown): Response =>
  new Response(JSON.stringify(value), { headers: { 'content-type': 'application/json' } })

const legacyAnswer = (request: Captured): Response => {
  const method = request.body['method']
  if (method === 'server/discover')
    return new Response(
      JSON.stringify({
        jsonrpc: '2.0',
        error: { code: -32000, message: 'Bad Request: Server not initialized' },
        id: null,
      }),
      { status: 400, headers: { 'content-type': 'application/json' } },
    )
  if (method === 'initialize')
    return json({
      jsonrpc: '2.0',
      id: request.body['id'],
      result: { protocolVersion: '2025-06-18', capabilities: {}, serverInfo: { name: 's' } },
    })
  if (method === 'tools/list')
    return json({
      jsonrpc: '2.0',
      id: request.body['id'],
      result: { tools: [{ name: 'search', inputSchema: { type: 'object' } }] },
    })
  if (method === 'tools/call')
    return json({
      jsonrpc: '2.0',
      id: request.body['id'],
      result: { content: [{ type: 'text', text: 'legacy works' }] },
    })
  return new Response(null, { status: 202 })
}

const stubFetch = (): { requests: Captured[]; restore: () => void } => {
  const original = globalThis.fetch
  const requests: Captured[] = []
  globalThis.fetch = (async (_input: string | URL | Request, init?: RequestInit) => {
    const request: Captured = {
      method: init?.method ?? 'GET',
      headers: Object.fromEntries(new Headers(init?.headers).entries()),
      body:
        typeof init?.body === 'string' ? (JSON.parse(init.body) as Record<string, unknown>) : {},
    }
    requests.push(request)
    return legacyAnswer(request)
  }) as typeof globalThis.fetch
  return {
    requests,
    restore: () => {
      globalThis.fetch = original
    },
  }
}

const rows: readonly McpCloudRow[] = [
  { source: 'user', spec: { name: 'docs', transport: { kind: 'http', url: SERVER_URL } } },
]

const methodsOf = (requests: readonly Captured[]): (string | undefined)[] =>
  requests.map((request) =>
    typeof request.body['method'] === 'string' ? request.body['method'] : undefined,
  )

describe('a server that does not speak 2026-07-28', () => {
  it('keeps the exact legacy tool-call requests and sends one probe on load only', async () => {
    const fetched = stubFetch()
    try {
      const daemon = fakeDaemon()
      const loaded = await loadTools({ daemon, rows })
      expect(methodsOf(fetched.requests)).toEqual([
        'server/discover',
        'initialize',
        'notifications/initialized',
        'tools/list',
      ])
      expect(loaded.snapshot.servers[0]?.protocol).toBeUndefined()

      const before = fetched.requests.length
      const { ctx } = recordingRig(daemon, {
        records: [snapshotEventOf({ resource: MCP_TOOLS, value: loaded.snapshot })],
      })
      const pod = mcpPod({
        config: { read: async () => ({ rows, rejections: [] }) },
      })
      const tool = (pod.tools?.(ctx) ?? []).find(
        (candidate) => candidate.name === 'mcp__docs__search',
      )
      if (tool === undefined) throw new Error('the legacy tool was not bridged')
      const outcome = await tool.invoke(invocation({}))
      expect(outcome.ok).toBe(true)

      const call = fetched.requests.slice(before)
      expect(methodsOf(call)).toEqual([
        'initialize',
        'notifications/initialized',
        'tools/list',
        'tools/call',
      ])
      expect(call).toEqual([
        {
          method: 'POST',
          headers: {
            accept: 'application/json, text/event-stream',
            'content-type': 'application/json',
          },
          body: {
            jsonrpc: '2.0',
            id: '1',
            method: 'initialize',
            params: {
              protocolVersion: '2025-06-18',
              capabilities: {},
              clientInfo: { name: 'atlas', version: '0.1.0' },
            },
          },
        },
        {
          method: 'POST',
          headers: {
            accept: 'application/json, text/event-stream',
            'content-type': 'application/json',
          },
          body: { jsonrpc: '2.0', method: 'notifications/initialized' },
        },
        {
          method: 'POST',
          headers: {
            accept: 'application/json, text/event-stream',
            'content-type': 'application/json',
          },
          body: { jsonrpc: '2.0', id: '2', method: 'tools/list' },
        },
        {
          method: 'POST',
          headers: {
            accept: 'application/json, text/event-stream',
            'content-type': 'application/json',
          },
          body: {
            jsonrpc: '2.0',
            id: '3',
            method: 'tools/call',
            params: { name: 'search', arguments: {} },
          },
        },
      ])
      expect(
        methodsOf(fetched.requests).filter((method) => method === 'server/discover'),
      ).toHaveLength(1)
    } finally {
      fetched.restore()
    }
  })
})
