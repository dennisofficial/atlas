import { EMcpToken, type McpToken } from '@dltech/atlas-plugin-sdk'
import { afterAll, beforeAll, describe, expect, it } from 'bun:test'
import { McpServer, createMcpHandler } from '@modelcontextprotocol/server'
import { InMemoryTaskStore, TasksExtension } from '@modelcontextprotocol/server/ext/tasks'
import * as z from 'zod'

import { modernPlainCallOf } from '..'

type Captured = { body: Record<string, unknown> }

const store = new InMemoryTaskStore()
const timers = new Set<ReturnType<typeof setTimeout>>()

const handler = createMcpHandler(
  () => {
    const tasks = new TasksExtension(store, { defaultPollIntervalMs: 100 })
    const server = new McpServer({ name: 'plain-test', version: '1' }, { extensions: [tasks] })
    server.registerTool('work', { inputSchema: z.object({}) }, async (_args, ctx) => {
      const task = await tasks.create(ctx, { ttlMs: 3_600_000 })
      const handle = store.handle(task.taskId)
      const timer = setTimeout(() => {
        timers.delete(timer)
        if (!handle.signal.aborted)
          void handle.complete({ content: [{ type: 'text', text: 'timed completion' }] })
      }, 30)
      timers.add(timer)
      return task
    })
    return server
  },
  { legacy: 'reject' },
)

let upstream: ReturnType<typeof Bun.serve>
let recorder: ReturnType<typeof Bun.serve>
let url = ''
const requests: Captured[] = []

const tokenOf = async (): Promise<McpToken> => ({
  kind: EMcpToken.Granted,
  accessToken: 'test-token',
})

const capabilitiesOf = (method: string): Record<string, unknown> | undefined => {
  const request = requests.find((entry) => entry.body['method'] === method)
  const params = request?.body['params'] as Record<string, unknown> | undefined
  const meta = params?.['_meta'] as Record<string, unknown> | undefined
  return meta?.['io.modelcontextprotocol/clientCapabilities'] as Record<string, unknown> | undefined
}

beforeAll(() => {
  upstream = Bun.serve({
    hostname: '127.0.0.1',
    port: 0,
    fetch: (request: Request) => handler.fetch(request),
  })
  const target = `http://127.0.0.1:${upstream.port}/mcp`
  recorder = Bun.serve({
    hostname: '127.0.0.1',
    port: 0,
    fetch: async (request: Request) => {
      const text = await request.text()
      if (text !== '') requests.push({ body: JSON.parse(text) as Record<string, unknown> })
      return await fetch(
        new Request(target, {
          method: request.method,
          headers: request.headers,
          ...(text === '' ? {} : { body: text }),
        }),
      )
    },
  })
  url = `http://127.0.0.1:${recorder.port}/mcp`
})

afterAll(async () => {
  for (const timer of timers) clearTimeout(timer)
  store.close()
  await recorder.stop(true)
  await upstream.stop(true)
})

describe('a plain call to a modern server', () => {
  it('never asks for the tasks extension, so the server cannot answer with a task', async () => {
    const failed = modernPlainCallOf({
      server: 'docs',
      url,
      headers: undefined,
      token: tokenOf,
      discover: undefined,
      tool: 'work',
      input: {},
    })

    await expect(failed).rejects.toThrow(/requires the request to declare/)

    const declared = capabilitiesOf('server/discover')?.['extensions'] as
      | Record<string, unknown>
      | undefined
    expect(declared?.['io.modelcontextprotocol/tasks']).toBeUndefined()
    expect(capabilitiesOf('tools/call')?.['extensions']).toBeUndefined()
  })
})
