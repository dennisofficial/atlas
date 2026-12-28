import {
  Client,
  SdkErrorCode,
  SdkHttpError,
  StreamableHTTPClientTransport,
  UnauthorizedError,
  type DiscoverResult,
} from '@modelcontextprotocol/client'
import { TasksClientExtension } from '@modelcontextprotocol/client/ext/tasks'
import type { McpTaskAnswer } from '@dltech/atlas-core'
import { EMcpToken, type McpToken, type PodMcpServerInfo } from '@dltech/atlas-plugin-sdk'

import { HTTP_TIMEOUT_MS } from './http'
import { serverInfoOf } from './server-info'
import { isUnknownTask, taskAnswerOf } from './task-answer'
import type { McpCallResult, McpToolInfo } from './types'
import { McpTransportError, McpUnauthorizedError, McpUnavailableError, callResultOf } from './types'

export const MCP_TASK_PROTOCOL = '2026-07-28'

export const MCP_TASK_CHECK_TIMEOUT_MS = 15_000

export type McpTokenSource = () => Promise<McpToken>

const signInTextOf = (server: string): string =>
  `the '${server}' MCP server needs a sign-in; call operator_mcp_sign_in to start one`

const bearerOf = (args: { token: McpToken; server: string }): string | undefined => {
  const token = args.token
  if (token.kind === EMcpToken.Granted) return token.accessToken
  if (token.kind === EMcpToken.Unavailable) throw new McpUnavailableError(token.reason)
  if (token.kind === EMcpToken.Refused) throw new McpTransportError(token.reason)
  return undefined
}

const authOf = (args: { source: McpTokenSource; server: string }) => {
  let held: McpToken | undefined
  const current = async (): Promise<McpToken> => (held ??= await args.source())
  return {
    token: async () => bearerOf({ token: await current(), server: args.server }),
    onUnauthorized: async () => {
      held = await args.source()
    },
  }
}

type ModernConnection = {
  client: Client
  tasks: TasksClientExtension | undefined
  close: () => Promise<void>
}

const connectOf = async (args: {
  url: string
  headers: Readonly<Record<string, string>> | undefined
  token: McpTokenSource
  server: string
  discover?: unknown
  timeoutMs?: number
  tasks: boolean
}): Promise<ModernConnection> => {
  const tasks = args.tasks ? new TasksClientExtension() : undefined
  const client = new Client(
    { name: 'atlas', version: '0.1.0' },
    {
      ...(tasks === undefined ? {} : { extensions: [tasks] }),
      capabilities: {},
      versionNegotiation: { mode: { pin: MCP_TASK_PROTOCOL } },
    },
  )
  const transport = new StreamableHTTPClientTransport(new URL(args.url), {
    ...(args.headers === undefined ? {} : { requestInit: { headers: { ...args.headers } } }),
    authProvider: authOf({ source: args.token, server: args.server }),
  })
  await client.connect(transport, {
    ...(args.timeoutMs === undefined ? {} : { timeout: args.timeoutMs }),
    ...(args.discover === undefined
      ? {}
      : { prior: { kind: 'modern' as const, discover: args.discover as DiscoverResult } }),
  })
  return { client, tasks, close: async () => await client.close() }
}

const taskConnectionOf = async (args: {
  url: string
  headers: Readonly<Record<string, string>> | undefined
  token: McpTokenSource
  server: string
  discover?: unknown
  timeoutMs?: number
}): Promise<ModernConnection & { tasks: TasksClientExtension }> => {
  const opened = await connectOf({ ...args, tasks: true })
  if (opened.tasks === undefined)
    throw new McpTransportError(
      `the '${args.server}' MCP server opened without the tasks extension`,
    )
  return { ...opened, tasks: opened.tasks }
}

const modernErrorsOf = async <T>(args: { server: string; run: () => Promise<T> }): Promise<T> => {
  try {
    return await args.run()
  } catch (error) {
    if (isUnauthorizedError(error)) throw new McpUnauthorizedError(signInTextOf(args.server))
    throw error
  }
}

const toolOf = (raw: unknown): McpToolInfo | undefined => {
  if (typeof raw !== 'object' || raw === null) return undefined
  const tool = raw as {
    name?: unknown
    description?: unknown
    inputSchema?: unknown
    annotations?: unknown
  }
  if (typeof tool.name !== 'string' || tool.name === '') return undefined
  return {
    name: tool.name,
    ...(typeof tool.description === 'string' ? { description: tool.description } : {}),
    ...(tool.inputSchema === undefined ? {} : { inputSchema: tool.inputSchema }),
    ...(tool.annotations === undefined
      ? {}
      : { annotations: tool.annotations as McpToolInfo['annotations'] }),
  }
}

export type McpModernServer = {
  discover: unknown
  tools: readonly McpToolInfo[]
  instructions: string | undefined
  serverInfo: PodMcpServerInfo | undefined
}

export const modernServerOf = async (args: {
  url: string
  headers: Readonly<Record<string, string>> | undefined
  token: McpTokenSource
  server: string
  timeoutMs?: number
}): Promise<McpModernServer> => {
  const opened = await connectOf({ ...args, tasks: false })
  try {
    const listed = await opened.client.listTools()
    const version = opened.client.getServerVersion()
    return {
      discover: opened.client.getDiscoverResult(),
      tools: listed.tools.flatMap((tool) => {
        const info = toolOf(tool)
        return info === undefined ? [] : [info]
      }),
      instructions: opened.client.getInstructions(),
      serverInfo: version === undefined ? undefined : serverInfoOf({ serverInfo: version }),
    }
  } finally {
    await opened.close().catch(() => undefined)
  }
}

export type McpModernCall =
  | { kind: 'result'; result: McpCallResult }
  | { kind: 'task'; task: { serverTaskId: string; pollIntervalMs: number | undefined } }

const callParamsOf = (args: { tool: string; input: unknown }) => ({
  name: args.tool,
  ...(args.input === null ? {} : { arguments: args.input as Record<string, unknown> }),
})

export const modernPlainCallOf = async (args: {
  server: string
  url: string
  headers: Readonly<Record<string, string>> | undefined
  token: McpTokenSource
  discover: unknown
  tool: string
  input: unknown
  signal?: AbortSignal | undefined
  timeoutMs?: number
}): Promise<McpCallResult> =>
  await modernErrorsOf({
    server: args.server,
    run: async () => {
      const opened = await connectOf({ ...args, tasks: false })
      try {
        const result = await opened.client.callTool(callParamsOf(args), {
          ...(args.signal === undefined ? {} : { signal: args.signal }),
          timeout: args.timeoutMs ?? HTTP_TIMEOUT_MS,
        })
        return callResultOf(result)
      } finally {
        await opened.close().catch(() => undefined)
      }
    },
  })

export const modernCallOf = async (args: {
  server: string
  url: string
  headers: Readonly<Record<string, string>> | undefined
  token: McpTokenSource
  discover: unknown
  tool: string
  input: unknown
  signal?: AbortSignal | undefined
  timeoutMs?: number
}): Promise<McpModernCall> =>
  await modernErrorsOf({
    server: args.server,
    run: async () => {
      const opened = await taskConnectionOf(args)
      try {
        const outcome = await opened.tasks.callTool(callParamsOf(args), {
          ...(args.signal === undefined ? {} : { signal: args.signal }),
          timeout: args.timeoutMs ?? HTTP_TIMEOUT_MS,
        })
        if (outcome.kind === 'result')
          return { kind: 'result', result: callResultOf(outcome.result) }
        return {
          kind: 'task',
          task: {
            serverTaskId: outcome.task.taskId,
            pollIntervalMs: outcome.task.pollIntervalMs,
          },
        }
      } finally {
        await opened.close().catch(() => undefined)
      }
    },
  })

export const modernTaskOf = async (args: {
  server: string
  url: string
  headers: Readonly<Record<string, string>> | undefined
  token: McpTokenSource
  discover: unknown
  taskId: string
  timeoutMs?: number
}): Promise<McpTaskAnswer | undefined> =>
  await modernErrorsOf({
    server: args.server,
    run: async () => {
      const opened = await taskConnectionOf(args)
      try {
        return taskAnswerOf(
          await opened.tasks.get(args.taskId, { timeout: args.timeoutMs ?? HTTP_TIMEOUT_MS }),
        )
      } catch (error) {
        if (isUnknownTask(error)) return undefined
        throw error
      } finally {
        await opened.close().catch(() => undefined)
      }
    },
  })

export const modernCancelOf = async (args: {
  server: string
  url: string
  headers: Readonly<Record<string, string>> | undefined
  token: McpTokenSource
  discover: unknown
  taskId: string
  timeoutMs?: number
}): Promise<void> =>
  await modernErrorsOf({
    server: args.server,
    run: async () => {
      const opened = await taskConnectionOf(args)
      try {
        await opened.tasks.cancel(args.taskId, { timeout: args.timeoutMs ?? HTTP_TIMEOUT_MS })
      } finally {
        await opened.close().catch(() => undefined)
      }
    },
  })

export const isUnauthorizedError = (error: unknown): boolean =>
  error instanceof UnauthorizedError ||
  (error instanceof SdkHttpError && error.code === SdkErrorCode.ClientHttpAuthentication)
