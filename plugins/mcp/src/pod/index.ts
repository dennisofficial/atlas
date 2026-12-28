import {
  EMPTY_POD,
  readResource,
  type PluginPodContext,
  type PodResource,
  type PodSlot,
} from '@dltech/atlas-plugin-sdk'
import type { JsonValue } from '@dltech/atlas-core'

import type { LoadedMcpEntry } from '../core'
import type { McpConfigPort } from './config'
import { mcpConfigResource, mcpToolsResource, resolveMcpServers } from './resources'
import { McpSignInBook } from './sign-in-book'
import { McpSignInTool } from './sign-in'
import { CONNECT_TIMEOUT_MS, McpClients, entryTokenSourceOf } from './clients'
import { modernCallOf, modernPlainCallOf } from './modern'
import { bridgeToolsOf } from './tools-of'
import { resultSaverOf } from './full-result'
import { McpTransportError } from './types'

export { MCP_NAME_PREFIX, McpBridgeTool } from './bridge-tool'
export { mcpInstructionsDraftsOf } from './instructions'
export { mcpRosterDraftsOf, rowsOf } from './roster'
export {
  MCP_CONFIG,
  MCP_TOOLS,
  mcpConfigResource,
  mcpToolsResource,
  resolveMcpServers,
} from './resources'
export { McpSignInTool } from './sign-in'
export { loadMcpConfig, type McpCloudRead, type McpConfigPort } from './config'
export {
  EMcpServerStatus,
  hashOf,
  mcpConfigSnapshotSchema,
  mcpToolsSnapshotSchema,
  type McpConfigSnapshot,
  type McpConfiguredServer,
  type McpServerTools,
  type McpToolsSnapshot,
} from './snapshot'
export { McpClients, firstThen, mcpTokenOf, serverIdOf } from './clients'
export type { McpTokenSource } from './modern'
export { cappedOf, taskResultTextOf } from './render'
export {
  MCP_TASK_CHECK_TIMEOUT_MS,
  MCP_TASK_PROTOCOL,
  modernCallOf,
  modernPlainCallOf,
  modernServerOf,
} from './modern'
export { modernAnswerOf, modernCancelOf, modernTaskOf } from './modern-task'
export { isUnknownTask } from './task-answer'
export { HttpClient } from './http'
export { ProxyClient } from './proxy'
export { StdioClient } from './stdio'
export type { McpCallResult, McpConnection, McpToolInfo, McpTransportClient } from './types'
export { callResultOf, McpTransportError, McpUnauthorizedError } from './types'

export type McpPodArgs = {
  config: McpConfigPort
  connectTimeoutMs?: number
}

export const mcpPod = (args: McpPodArgs): PodSlot => {
  const connectTimeoutMs = args.connectTimeoutMs ?? CONNECT_TIMEOUT_MS
  const signIns = new McpSignInBook()
  const clients = new McpClients({ timeoutMs: connectTimeoutMs })
  const config: PodResource<import('./snapshot').McpConfigSnapshot> = mcpConfigResource(args)
  const tools: PodResource<import('./snapshot').McpToolsSnapshot> = mcpToolsResource({
    config: args.config,
    connectTimeoutMs,
    signIns,
  })

  const entryOf = async (lookup: {
    ctx: PluginPodContext
    name: string
    directory: string | undefined
  }): Promise<LoadedMcpEntry> => {
    if (lookup.directory === undefined)
      throw new McpTransportError(`the '${lookup.name}' MCP server has no recorded configuration`)
    const merged = await resolveMcpServers({ ctx: lookup.ctx, config: args.config })
    const entry = merged.servers.find((candidate) => candidate.name === lookup.name)
    if (entry === undefined)
      throw new McpTransportError(`the '${lookup.name}' MCP server is no longer configured`)
    return entry
  }

  return {
    ...EMPTY_POD,
    resources: [config, tools],
    tools: (ctx) => {
      const snapshot = readResource({ ctx, resource: tools })
      const modernOf = (name: string) => {
        const row = snapshot?.servers.find((server) => server.name === name)
        return row?.protocol === 'modern' && row.discover !== undefined ? row.discover : undefined
      }
      return [
        ...bridgeToolsOf({
          snapshot,
          call: async (server, call) => {
            const entry = await entryOf({ ctx, name: server, directory: snapshot?.directory })
            const discover = modernOf(server)
            if (discover !== undefined && entry.transport?.kind === 'http') {
              const url = entry.transport.url
              const token = entryTokenSourceOf({ ctx, entry, url })
              const args = {
                server,
                url,
                headers: entry.transport.headers,
                token,
                discover,
                tool: call.tool,
                input: call.input,
                ...(call.signal === undefined ? {} : { signal: call.signal }),
              }
              if (ctx.subAgent !== undefined)
                return { kind: 'result' as const, result: await modernPlainCallOf(args) }
              return await modernCallOf(args)
            }
            const client = await clients.clientFor(async () => entry, ctx)
            return {
              kind: 'result' as const,
              result: await client.callTool({
                name: call.tool,
                input: call.input,
                ...(call.signal === undefined ? {} : { signal: call.signal }),
              }),
            }
          },
          ...(ctx.subAgent === undefined
            ? {
                recordTask: async (record: {
                  server: string
                  threadId: string
                  toolCallId: string
                  tool: string
                  serverTaskId: string
                  pollIntervalMs: number | undefined
                }) => {
                  const entry = await entryOf({
                    ctx,
                    name: record.server,
                    directory: snapshot?.directory,
                  })
                  if (entry.transport?.kind !== 'http')
                    return { ok: false as const, reason: 'the server has no URL to follow' }
                  return await ctx.control.mcp.task({
                    threadId: record.threadId,
                    toolCallId: record.toolCallId,
                    server: record.server,
                    serverUrl: entry.transport.url,
                    tool: record.tool,
                    serverTaskId: record.serverTaskId,
                    ...(modernOf(record.server) === undefined
                      ? {}
                      : { discover: modernOf(record.server) as JsonValue }),
                    pollIntervalMs: record.pollIntervalMs ?? 2_000,
                  })
                },
              }
            : {}),
          save: resultSaverOf(ctx),
        }),
        new McpSignInTool({ ctx, resource: config, signIns }),
      ]
    },
  }
}
