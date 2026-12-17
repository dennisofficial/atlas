import type { Plugin } from '@dltech/atlas-plugin-sdk'

import { defineSdkPlugin } from '../define-plugin'
import { CONNECT_TIMEOUT_MS, closeOf, connectOf, type Connection } from './connection'
import { promptsOf } from './render'
import { loadMcpSdk } from './sdk'
import { toolsOf } from './tool'
import type { McpPlugin, McpPluginOptions, McpServer } from './types'

const CALL_TIMEOUT_MS = 30_000

const SERVER_NAME = /^[A-Za-z0-9_-]+$/

const TOOL_SEPARATOR = '__'

const serversOf = (servers: readonly McpServer[]): readonly McpServer[] => {
  const names = new Set<string>()
  for (const server of servers) {
    if (!SERVER_NAME.test(server.name))
      throw new Error(
        `the MCP server name '${server.name}' may only use letters, digits, '_' and '-'`,
      )
    if (server.name.includes(TOOL_SEPARATOR))
      throw new Error(`the MCP server name '${server.name}' cannot contain '__'`)
    if (names.has(server.name)) throw new Error(`two MCP servers are named '${server.name}'`)
    names.add(server.name)
    if (server.transport.kind === 'stdio' && server.transport.command.trim() === '')
      throw new Error(`the '${server.name}' MCP server needs a command to run`)
    if (server.transport.kind === 'http') {
      try {
        const { protocol } = new URL(server.transport.url)
        if (protocol !== 'https:' && protocol !== 'http:') throw new Error('Expected HTTP')
      } catch {
        throw new Error(`the '${server.name}' MCP server needs a valid URL`)
      }
    }
  }
  return [...servers]
}

export const mcpPlugin = async (options: McpPluginOptions): Promise<McpPlugin> => {
  const servers = serversOf(options.servers)
  const connectTimeoutMs = options.connectTimeoutMs ?? CONNECT_TIMEOUT_MS
  const callTimeoutMs = options.callTimeoutMs ?? CALL_TIMEOUT_MS
  const sdk = await loadMcpSdk()
  const connections: Connection[] = []
  let plugin: Plugin
  try {
    for (const server of servers) {
      connections.push(await connectOf({ sdk, server, connectTimeoutMs }))
    }
    const tools = toolsOf({ connections, callTimeoutMs })
    plugin = defineSdkPlugin({
      name: 'mcp',
      tools: () => tools,
      prompts: promptsOf(connections),
    })
  } catch (error) {
    await closeOf(connections)
    throw error
  }

  let closing: Promise<void> | undefined
  return { ...plugin, close: () => (closing ??= closeOf(connections)) }
}
