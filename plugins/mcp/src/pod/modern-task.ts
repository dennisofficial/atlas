import type { EMcpTaskLinkAction, McpTaskAnswer } from '@dltech/atlas-core'
import type { TasksClientExtension } from '@modelcontextprotocol/client/ext/tasks'

import { HTTP_TIMEOUT_MS } from './http'
import { modernErrorsOf, taskConnectionOf, type McpTokenSource } from './modern'
import { isUnknownTask, taskAnswerOf } from './task-answer'

type TaskRequest = {
  server: string
  url: string
  headers: Readonly<Record<string, string>> | undefined
  token: McpTokenSource
  discover: unknown
  taskId: string
  timeoutMs?: number
}

const onTaskOf = async <T>(args: {
  request: TaskRequest
  run: (opened: { tasks: TasksClientExtension; options: { timeout: number } }) => Promise<T>
}): Promise<T> =>
  await modernErrorsOf({
    server: args.request.server,
    run: async () => {
      const opened = await taskConnectionOf({ ...args.request, links: true })
      try {
        return await args.run({
          tasks: opened.tasks,
          options: { timeout: args.request.timeoutMs ?? HTTP_TIMEOUT_MS },
        })
      } finally {
        await opened.close().catch(() => undefined)
      }
    },
  })

export const modernTaskOf = async (args: TaskRequest): Promise<McpTaskAnswer | undefined> =>
  await onTaskOf({
    request: args,
    run: async ({ tasks, options }) => {
      try {
        return taskAnswerOf(await tasks.get(args.taskId, options))
      } catch (error) {
        if (isUnknownTask(error)) return undefined
        throw error
      }
    },
  })

export const modernCancelOf = async (args: TaskRequest): Promise<void> =>
  await onTaskOf({
    request: args,
    run: async ({ tasks, options }) => await tasks.cancel(args.taskId, options),
  })

export const modernAnswerOf = async (
  args: TaskRequest & { answers: readonly { key: string; action: EMcpTaskLinkAction }[] },
): Promise<void> =>
  await onTaskOf({
    request: args,
    run: async ({ tasks, options }) =>
      await tasks.update(
        args.taskId,
        Object.fromEntries(args.answers.map(({ key, action }) => [key, { action }])),
        options,
      ),
  })
