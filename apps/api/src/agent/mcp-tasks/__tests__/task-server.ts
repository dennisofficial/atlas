export type StubTask = {
  status: string
  pollIntervalMs?: number
  statusMessage?: string
  result?: unknown
  inputRequests?: unknown
}

export const STUB_DISCOVER = {
  resultType: 'complete',
  supportedVersions: ['2026-07-28'],
  capabilities: { extensions: { 'io.modelcontextprotocol/tasks': {} }, tools: {} },
  ttlMs: 0,
  cacheScope: 'private',
  _meta: { 'io.modelcontextprotocol/serverInfo': { name: 'stub', version: '1' } },
}

const taskOf = (args: { taskId: string; task: StubTask }): Record<string, unknown> => ({
  resultType: 'complete',
  taskId: args.taskId,
  status: args.task.status,
  createdAt: '2026-12-28T10:00:00.000Z',
  lastUpdatedAt: '2026-12-28T10:00:00.000Z',
  ttlMs: 3_600_000,
  ...(args.task.pollIntervalMs === undefined ? {} : { pollIntervalMs: args.task.pollIntervalMs }),
  ...(args.task.statusMessage === undefined ? {} : { statusMessage: args.task.statusMessage }),
  ...(args.task.result === undefined ? {} : { result: args.task.result }),
  ...(args.task.inputRequests === undefined ? {} : { inputRequests: args.task.inputRequests }),
  _meta: { 'io.modelcontextprotocol/serverInfo': { name: 'stub', version: '1' } },
})

export const mcpTaskStubOf = () => {
  const handlers = new Map<string, () => Promise<StubTask>>()
  const gets: string[] = []
  const cancels: string[] = []
  const server = Bun.serve({
    hostname: '127.0.0.1',
    port: 0,
    fetch: async (request: Request) => {
      const body = JSON.parse(await request.text()) as {
        id: unknown
        method?: string
        params?: { taskId?: string }
      }
      const answer = (result: unknown): Response =>
        Response.json({ jsonrpc: '2.0', id: body['id'], result })
      if (body.method === 'server/discover') return answer(STUB_DISCOVER)
      if (body.method === 'tasks/get') {
        const taskId = body.params?.taskId ?? ''
        gets.push(taskId)
        const handler = handlers.get(taskId)
        return answer(
          taskOf({ taskId, task: handler === undefined ? { status: 'working' } : await handler() }),
        )
      }
      if (body.method === 'tasks/cancel') {
        cancels.push(body.params?.taskId ?? '')
        return answer({ resultType: 'complete' })
      }
      return new Response(null, { status: 202 })
    },
  })
  return {
    url: `http://127.0.0.1:${server.port}/mcp`,
    gets,
    cancels,
    holds(taskId: string, handler: () => Promise<StubTask>): void {
      handlers.set(taskId, handler)
    },
    stop: async () => {
      await server.stop(true)
    },
  }
}

export const gateOf = () => {
  let open = (): void => {}
  const opened = new Promise<void>((resolve) => {
    open = resolve
  })
  return { opened, open }
}
