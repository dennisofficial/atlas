import { McpServer, createMcpHandler } from '@modelcontextprotocol/server'
import { InMemoryTaskStore, TasksExtension } from '@modelcontextprotocol/server/ext/tasks'
import { z } from 'zod'

export const TASK_SERVER = 'docs'

export const TASK_TOOL = 'work'

export const TASK_ANSWER = 'the docs index holds 9 pages'

export const TASK_POLL_INTERVAL_MS = 1_000

const HELD_CHECK_MS = 2_000

export type TaskServer = {
  url: string
  created: readonly string[]
  checks: number
  start(): Promise<string>
  holdChecks(): void
  resumeChecks(): void
  complete(taskId: string): Promise<void>
  reset(): void
  stop(): Promise<void>
}

const serve = (): TaskServer => {
  const store = new InMemoryTaskStore()
  const created: string[] = []
  const taskServer: TaskServer = {
    url: '',
    get created() {
      return created
    },
    checks: 0,
    start: async () => {
      const task = await store.create({
        ttlMs: 3_600_000,
        pollIntervalMs: TASK_POLL_INTERVAL_MS,
      })
      created.push(task.taskId)
      return task.taskId
    },
    holdChecks: () => {
      holding = true
    },
    resumeChecks: () => {
      holding = false
      resumed?.()
      resumed = undefined
    },
    complete: async (taskId) => {
      await store.handle(taskId).complete({ content: [{ type: 'text', text: TASK_ANSWER }] })
    },
    reset: () => {
      created.length = 0
      taskServer.checks = 0
      taskServer.resumeChecks()
    },
    stop: async () => {
      taskServer.resumeChecks()
      store.close()
      await http.stop(true)
    },
  }
  let holding = false
  let resumed: (() => void) | undefined
  const handler = createMcpHandler(
    () => {
      const tasks = new TasksExtension(store, { defaultPollIntervalMs: TASK_POLL_INTERVAL_MS })
      const server = new McpServer({ name: TASK_SERVER, version: '1' }, { extensions: [tasks] })
      server.registerTool(
        TASK_TOOL,
        { description: 'start the docs index', inputSchema: z.object({}) },
        async (_input, ctx) => {
          const task = await tasks.create(ctx, {
            ttlMs: 3_600_000,
            pollIntervalMs: TASK_POLL_INTERVAL_MS,
          })
          created.push(task.taskId)
          return task
        },
      )
      return server
    },
    { legacy: 'reject' },
  )
  const held = async (): Promise<void> => {
    if (!holding) return
    holding = false
    await new Promise<void>((resolve) => {
      const timer = setTimeout(resolve, HELD_CHECK_MS)
      resumed = () => {
        clearTimeout(timer)
        resolve()
      }
    })
    resumed = undefined
  }
  const http = Bun.serve({
    hostname: '127.0.0.1',
    port: 0,
    fetch: async (request) => {
      const body = await request.clone().text()
      if (body.includes('"tasks/get"')) {
        taskServer.checks += 1
        await held()
      }
      return await handler.fetch(request)
    },
  })
  taskServer.url = `http://127.0.0.1:${http.port}/mcp`
  return taskServer
}

let running: TaskServer | undefined

export const taskServerOf = (): TaskServer => (running ??= serve())
