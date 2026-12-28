import { EMcpToken, type McpToken } from '@dltech/atlas-plugin-sdk'
import { afterEach, beforeEach, describe, expect, it } from 'bun:test'

import { modernCallOf } from '..'

const CAPABILITIES = 'io.modelcontextprotocol/clientCapabilities'
const TASKS = 'io.modelcontextprotocol/tasks'

type Declared = { elicitation?: Record<string, unknown>; extensions?: Record<string, unknown> }

const DISCOVER = {
  resultType: 'complete',
  supportedVersions: ['2026-07-28'],
  capabilities: { extensions: { [TASKS]: {} }, tools: {} },
  ttlMs: 0,
  cacheScope: 'private',
  _meta: { 'io.modelcontextprotocol/serverInfo': { name: 'hosts', version: '1' } },
}

const TASK = {
  resultType: 'task',
  taskId: 'task-1',
  status: 'working',
  createdAt: '2026-12-28T10:00:00.000Z',
  lastUpdatedAt: '2026-12-28T10:00:00.000Z',
  ttlMs: 3_600_000,
  pollIntervalMs: 1_000,
}

const PLAIN = { resultType: 'complete', content: [{ type: 'text', text: 'open this link' }] }

const ASKS = {
  resultType: 'input_required',
  inputRequests: {
    approval: {
      method: 'elicitation/create',
      params: { mode: 'url', url: 'https://hosts.example.com/go', message: 'Approve it' },
    },
  },
}

const tokenOf = async (): Promise<McpToken> => ({ kind: EMcpToken.Granted, accessToken: 'token' })

describe('a task call that declares link support', () => {
  let server: ReturnType<typeof Bun.serve>
  let calls: Declared[]
  let answerOf: (declared: Declared) => unknown

  beforeEach(() => {
    calls = []
    server = Bun.serve({
      hostname: '127.0.0.1',
      port: 0,
      fetch: async (request) => {
        const body = JSON.parse(await request.text()) as {
          id?: unknown
          method?: string
          params?: { _meta?: Record<string, unknown> }
        }
        if (body.id === undefined) return new Response(null, { status: 202 })
        const answer = (result: unknown) => Response.json({ jsonrpc: '2.0', id: body.id, result })
        if (body.method !== 'tools/call') return answer(DISCOVER)
        const declared = (body.params?._meta?.[CAPABILITIES] ?? {}) as Declared
        calls.push(declared)
        return answer(answerOf(declared))
      },
    })
  })

  afterEach(async () => {
    await server.stop(true)
  })

  const call = async () =>
    await modernCallOf({
      server: 'hosts',
      url: `http://127.0.0.1:${server.port}/mcp`,
      headers: undefined,
      token: tokenOf,
      discover: DISCOVER,
      tool: 'create_node',
      input: {},
    })

  it('gets a task from a server that needs both capabilities, and offers no forms', async () => {
    answerOf = (declared) =>
      declared.elicitation?.['url'] !== undefined && declared.extensions?.[TASKS] !== undefined
        ? TASK
        : PLAIN

    expect(await call()).toEqual({
      kind: 'task',
      task: { serverTaskId: 'task-1', pollIntervalMs: 1_000 },
    })
    expect(calls).toHaveLength(1)
    expect(calls[0]?.elicitation).toEqual({ url: {} })
  })

  it('calls again without link support when the server asks inside the call', async () => {
    answerOf = (declared) => (declared.elicitation === undefined ? PLAIN : ASKS)

    expect(await call()).toMatchObject({
      kind: 'result',
      result: { content: [{ type: 'text', text: 'open this link' }] },
    })
    expect(calls.map((declared) => declared.elicitation)).toEqual([{ url: {} }, undefined])
  })
})
