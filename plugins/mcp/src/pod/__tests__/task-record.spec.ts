import { toCallId } from '@dltech/atlas-core'
import { EMPTY_MCP_CONTROL, EMcpToken, type McpToken } from '@dltech/atlas-plugin-sdk'
import { afterAll, beforeAll, describe, expect, it } from 'bun:test'
import { McpServer, createMcpHandler } from '@modelcontextprotocol/server'
import { InMemoryTaskStore, TasksExtension } from '@modelcontextprotocol/server/ext/tasks'
import * as z from 'zod'

import type { McpCloudRow } from '../../core'
import { mcpPod } from '..'
import { MCP_TOOLS } from '../resources'
import { invocation } from './rig'
import { fakeDaemon, loadTools, recordingRig, snapshotEventOf } from './support'

const store = new InMemoryTaskStore()

const handler = createMcpHandler(
  () => {
    const tasks = new TasksExtension(store, { defaultPollIntervalMs: 100 })
    const server = new McpServer({ name: 'record-test', version: '1' }, { extensions: [tasks] })
    server.registerTool('work', { inputSchema: z.object({}) }, async (_args, ctx) =>
      tasks.create(ctx, { ttlMs: 3_600_000 }),
    )
    return server
  },
  { legacy: 'reject' },
)

let server: ReturnType<typeof Bun.serve>
let url = ''

beforeAll(() => {
  server = Bun.serve({
    hostname: '127.0.0.1',
    port: 0,
    fetch: (request: Request) => handler.fetch(request),
  })
  url = `http://127.0.0.1:${server.port}/mcp`
})

afterAll(async () => {
  store.close()
  await server.stop(true)
})

describe('the row a task answer starts', () => {
  it('carries the plain tool call id the transcript shows, not the run-qualified key', async () => {
    const rows: readonly McpCloudRow[] = [
      { source: 'user', spec: { name: 'docs', transport: { kind: 'http', url } } },
    ]
    const daemon = fakeDaemon()
    const recorded: { toolCallId: string; serverTaskId: string }[] = []
    const mcp = {
      ...EMPTY_MCP_CONTROL,
      token: async (): Promise<McpToken> => ({
        kind: EMcpToken.Granted,
        accessToken: 'token-1',
      }),
      task: async (request: { toolCallId: string; serverTaskId: string }) => {
        recorded.push({ toolCallId: request.toolCallId, serverTaskId: request.serverTaskId })
        return { ok: true as const }
      },
    }
    const loaded = await loadTools({ daemon, rows, mcp, connectTimeoutMs: 5_000 })
    const pod = mcpPod({ config: { read: async () => ({ rows, rejections: [] }) } })
    const { ctx } = recordingRig(daemon, {
      mcp,
      records: [snapshotEventOf({ resource: MCP_TOOLS, value: loaded.snapshot })],
    })
    const tool = (pod.tools?.(ctx) ?? []).find((entry) => entry.name === 'mcp__docs__work')
    if (tool === undefined) throw new Error('the modern task tool was not bridged')
    const outcome = await tool.invoke({
      ...invocation({}),
      callId: toCallId('call-9'),
      idempotencyKey: 'run-1:call-9',
    })

    expect(outcome.ok).toBe(true)
    expect(recorded).toHaveLength(1)
    expect(recorded[0]?.toolCallId).toBe('call-9')
  })
})
