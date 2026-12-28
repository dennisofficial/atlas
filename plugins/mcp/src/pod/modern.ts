import {
  Client,
  ProtocolError,
  SdkErrorCode,
  SdkHttpError,
  StreamableHTTPClientTransport,
  UnauthorizedError,
  type DiscoverResult,
} from '@modelcontextprotocol/client'
import { TasksClientExtension, type DetailedTask } from '@modelcontextprotocol/client/ext/tasks'
import {
  EMcpTaskStatus,
  messageOf,
  mcpTaskAnswerSchema,
  type McpTaskAnswer,
} from '@dltech/atlas-core'
import { EMcpToken, type McpToken } from '@dltech/atlas-plugin-sdk'

import type { McpCallResult, McpToolInfo } from './types'
import { McpTransportError, McpUnauthorizedError, callResultOf } from './types'

export const MCP_TASK_PROTOCOL = '2026-07-28'

export type McpTokenSource = () => Promise<McpToken>

const bearerOf = (token: McpToken): string | undefined => {
  if (token.kind === EMcpToken.Unavailable)
    throw new McpUnauthorizedError(
      'the MCP server needs a sign-in; call operator_mcp_sign_in to start one',
    )
  if (token.kind === EMcpToken.Refused) throw new McpTransportError(token.reason)
  return token.kind === EMcpToken.Granted ? token.accessToken : undefined
}

const authOf = (source: McpTokenSource) => ({
  token: async () => bearerOf(await source()),
  onUnauthorized: async () => undefined,
})

export type McpModernConnection = {
  client: Client
  tasks: TasksClientExtension
  close: () => Promise<void>
}

const connectOf = async (args: {
  url: string
  headers: Readonly<Record<string, string>> | undefined
  token: McpTokenSource
  discover?: unknown
  timeoutMs?: number
}): Promise<McpModernConnection> => {
  const tasks = new TasksClientExtension()
  const client = new Client(
    { name: 'atlas', version: '0.1.0' },
    {
      extensions: [tasks],
      capabilities: {},
      versionNegotiation: { mode: { pin: MCP_TASK_PROTOCOL } },
    },
  )
  const transport = new StreamableHTTPClientTransport(new URL(args.url), {
    ...(args.headers === undefined ? {} : { requestInit: { headers: { ...args.headers } } }),
    authProvider: authOf(args.token),
  })
  const options = {
    ...(args.timeoutMs === undefined ? {} : { timeout: args.timeoutMs }),
    ...(args.discover === undefined
      ? {}
      : { prior: { kind: 'modern' as const, discover: args.discover as DiscoverResult } }),
  }
  await client.connect(transport, options)
  return { client, tasks, close: async () => await client.close() }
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
}

export const modernServerOf = async (args: {
  url: string
  headers: Readonly<Record<string, string>> | undefined
  token: McpTokenSource
}): Promise<McpModernServer> => {
  const opened = await connectOf(args)
  try {
    const listed = await opened.client.listTools()
    const tools = listed.tools.flatMap((tool) => {
      const info = toolOf(tool)
      return info === undefined ? [] : [info]
    })
    return {
      discover: opened.client.getDiscoverResult(),
      tools,
      instructions: opened.client.getInstructions(),
    }
  } finally {
    await opened.close().catch(() => undefined)
  }
}

export type McpModernCall =
  | { kind: 'result'; result: McpCallResult }
  | { kind: 'task'; task: { serverTaskId: string; pollIntervalMs: number | undefined } }

export const modernPlainCallOf = async (args: {
  url: string
  headers: Readonly<Record<string, string>> | undefined
  token: McpTokenSource
  discover: unknown
  tool: string
  input: unknown
  signal?: AbortSignal | undefined
}): Promise<McpCallResult> => {
  const opened = await connectOf({ ...args, discover: args.discover })
  try {
    const result = await opened.client.callTool(
      args.input === null
        ? { name: args.tool }
        : { name: args.tool, arguments: args.input as Record<string, unknown> },
      { ...(args.signal === undefined ? {} : { signal: args.signal }) },
    )
    return callResultOf(result)
  } finally {
    await opened.close().catch(() => undefined)
  }
}

export const modernCallOf = async (args: {
  url: string
  headers: Readonly<Record<string, string>> | undefined
  token: McpTokenSource
  discover: unknown
  tool: string
  input: unknown
  signal?: AbortSignal | undefined
}): Promise<McpModernCall> => {
  const opened = await connectOf({ ...args, discover: args.discover })
  try {
    const outcome = await opened.tasks.callTool(
      args.input === null
        ? { name: args.tool }
        : { name: args.tool, arguments: args.input as Record<string, unknown> },
      { ...(args.signal === undefined ? {} : { signal: args.signal }) },
    )
    if (outcome.kind === 'result') return { kind: 'result', result: callResultOf(outcome.result) }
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
}

const statusOf = (status: DetailedTask['status']): EMcpTaskStatus => {
  switch (status) {
    case 'working':
      return EMcpTaskStatus.Working
    case 'input_required':
      return EMcpTaskStatus.InputRequired
    case 'completed':
      return EMcpTaskStatus.Completed
    case 'cancelled':
      return EMcpTaskStatus.Cancelled
    case 'failed':
      return EMcpTaskStatus.Failed
  }
}

const answerOf = (task: DetailedTask): McpTaskAnswer => {
  const record = task as unknown as Record<string, unknown>
  return mcpTaskAnswerSchema.parse({
    taskId: task.taskId,
    status: statusOf(task.status),
    ...(typeof record['statusMessage'] === 'string'
      ? { statusMessage: record['statusMessage'] }
      : {}),
    ...(typeof record['pollIntervalMs'] === 'number'
      ? { pollIntervalMs: record['pollIntervalMs'] }
      : {}),
    ...(record['result'] === undefined ? {} : { result: record['result'] }),
    ...(record['error'] === undefined ? {} : { error: errorOf(record['error']) }),
    ...(record['inputRequests'] === undefined ? {} : { inputRequests: record['inputRequests'] }),
  })
}

const errorOf = (raw: unknown): { code?: number; message: string } => {
  if (typeof raw !== 'object' || raw === null) return { message: messageOf(raw) }
  const record = raw as { code?: unknown; message?: unknown }
  return {
    ...(typeof record.code === 'number' ? { code: record.code } : {}),
    message: typeof record.message === 'string' ? record.message : messageOf(raw),
  }
}

export const isUnknownTask = (error: unknown): boolean =>
  (error instanceof ProtocolError && error.code === -32602) ||
  (typeof error === 'object' && error !== null && (error as { code?: unknown }).code === -32602)

export const modernTaskOf = async (args: {
  url: string
  headers: Readonly<Record<string, string>> | undefined
  token: McpTokenSource
  discover: unknown
  taskId: string
}): Promise<McpTaskAnswer | undefined> => {
  const opened = await connectOf({ ...args, discover: args.discover })
  try {
    return answerOf(await opened.tasks.get(args.taskId))
  } catch (error) {
    if (isUnknownTask(error)) return undefined
    throw error
  } finally {
    await opened.close().catch(() => undefined)
  }
}

export const modernCancelOf = async (args: {
  url: string
  headers: Readonly<Record<string, string>> | undefined
  token: McpTokenSource
  discover: unknown
  taskId: string
}): Promise<void> => {
  const opened = await connectOf({ ...args, discover: args.discover })
  try {
    await opened.tasks.cancel(args.taskId)
  } finally {
    await opened.close().catch(() => undefined)
  }
}

export const isUnauthorizedError = (error: unknown): boolean =>
  error instanceof UnauthorizedError ||
  (error instanceof SdkHttpError && error.code === SdkErrorCode.ClientHttpAuthentication)
