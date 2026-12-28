import { EMcpToken, type McpToken } from '@dltech/atlas-plugin-sdk'
import { afterAll, beforeAll, describe, expect, it } from 'bun:test'
import { McpServer, createMcpHandler } from '@modelcontextprotocol/server'
import { InMemoryTaskStore, TasksExtension } from '@modelcontextprotocol/server/ext/tasks'
import * as z from 'zod'

import {
  callResultOf,
  modernCancelOf,
  modernCallOf,
  modernServerOf,
  modernTaskOf,
  taskResultTextOf,
} from '..'
import { EMcpTaskStatus, type McpTaskAnswer } from '@dltech/atlas-core'

const store = new InMemoryTaskStore()
const timers = new Set<ReturnType<typeof setTimeout>>()

const handler = createMcpHandler(
  () => {
    const tasks = new TasksExtension(store, { defaultPollIntervalMs: 100 })
    const server = new McpServer({ name: 'tasks-test', version: '1' }, { extensions: [tasks] })
    server.registerTool(
      'work',
      { inputSchema: z.object({ hold: z.boolean().optional() }) },
      async (args, ctx) => {
        const task = await tasks.create(ctx, { ttlMs: 3_600_000 })
        const handle = store.handle(task.taskId)
        if (args.hold === true) return task
        const timer = setTimeout(() => {
          timers.delete(timer)
          if (!handle.signal.aborted)
            void handle.complete({ content: [{ type: 'text', text: 'timed completion' }] })
        }, 30)
        timers.add(timer)
        return task
      },
    )
    return server
  },
  { legacy: 'reject' },
)

let server: ReturnType<typeof Bun.serve>
let url = ''

const tokenOf = async (): Promise<McpToken> => ({
  kind: EMcpToken.Granted,
  accessToken: 'test-token',
})

const untilOf = async (
  taskId: string,
  statuses: readonly EMcpTaskStatus[],
): Promise<McpTaskAnswer> => {
  for (let attempt = 0; attempt < 40; attempt += 1) {
    const answer = await modernTaskOf({
      server: 'tasks-test',
      url,
      headers: undefined,
      token: tokenOf,
      discover: undefined,
      taskId,
    })
    if (answer !== undefined && statuses.includes(answer.status)) return answer
    await new Promise((resolve) => setTimeout(resolve, 50))
  }
  throw new Error(`the task ${taskId} never reached ${statuses.join(' or ')}`)
}

beforeAll(() => {
  server = Bun.serve({
    hostname: '127.0.0.1',
    port: 0,
    fetch: (request: Request) => handler.fetch(request),
  })
  url = `http://127.0.0.1:${server.port}/mcp`
})

afterAll(async () => {
  for (const timer of timers) clearTimeout(timer)
  store.close()
  await server.stop(true)
})

describe('a modern MCP server that answers a call with a task', () => {
  it('discovers the tasks extension and lists the tools', async () => {
    const server = await modernServerOf({
      server: 'tasks-test',
      url,
      headers: undefined,
      token: tokenOf,
    })

    expect(server.tools.map((tool) => tool.name)).toContain('work')
    expect(server.discover).toBeDefined()
  })

  it('returns the task id instead of a result, and follows it to the completed text', async () => {
    const called = await modernCallOf({
      server: 'tasks-test',
      url,
      headers: undefined,
      token: tokenOf,
      discover: undefined,
      tool: 'work',
      input: {},
    })
    if (called.kind !== 'task') throw new Error('expected the server to answer with a task')

    const answer = await untilOf(called.task.serverTaskId, [EMcpTaskStatus.Completed])
    expect(answer.status).toBe(EMcpTaskStatus.Completed)
    expect(taskResultTextOf(callResultOf(answer.result))).toBe('timed completion')
  })

  it('cancels a held task and reports it cancelled', async () => {
    const called = await modernCallOf({
      server: 'tasks-test',
      url,
      headers: undefined,
      token: tokenOf,
      discover: undefined,
      tool: 'work',
      input: { hold: true },
    })
    if (called.kind !== 'task') throw new Error('expected the server to answer with a task')

    await modernCancelOf({
      server: 'tasks-test',
      url,
      headers: undefined,
      token: tokenOf,
      discover: undefined,
      taskId: called.task.serverTaskId,
    })
    const answer = await untilOf(called.task.serverTaskId, [EMcpTaskStatus.Cancelled])
    expect(answer.status).toBe(EMcpTaskStatus.Cancelled)
  })

  it('reports an unknown task as undefined', async () => {
    const answer = await modernTaskOf({
      server: 'tasks-test',
      url,
      headers: undefined,
      token: tokenOf,
      discover: undefined,
      taskId: 'no-such-task',
    })
    expect(answer).toBeUndefined()
  })
})
