import type { Plugin } from '@dltech/atlas-plugin-sdk'

import { defineSdkPlugin } from '../define-plugin'
import {
  CONNECT_TIMEOUT_MS,
  adoptOf,
  closeOf,
  connectOf,
  toolSetOf,
  toolsOfConnections,
  type Connection,
} from './connection'
import { loadMcp } from './load'
import { promptsOf } from './prompts'
import type { McpPlugin, McpPluginOptions, McpServer } from './types'

const CALL_TIMEOUT_MS = 30_000

const SOURCE_NAME = /^[A-Za-z0-9_-]+$/

const TOOL_SEPARATOR = '__'

const nameOf = (args: { name: string; kind: string }): string => {
  if (!SOURCE_NAME.test(args.name))
    throw new Error(
      `the MCP ${args.kind} name '${args.name}' may only use letters, digits, '_' and '-'`,
    )
  if (args.name.includes(TOOL_SEPARATOR))
    throw new Error(`the MCP ${args.kind} name '${args.name}' cannot contain '__'`)
  return args.name
}

const serverNamesOf = (servers: readonly McpServer[]): readonly McpServer[] => {
  for (const server of servers) {
    nameOf({ name: server.name, kind: 'server' })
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

const uniqueNamesOf = (names: readonly string[]): readonly string[] => {
  const seen = new Set<string>()
  for (const name of names) {
    if (seen.has(name)) throw new Error(`two MCP sources are named '${name}'`)
    seen.add(name)
  }
  return names
}

const positiveOf = (args: {
  value: number | undefined
  fallback: number
  name: string
}): number => {
  if (args.value === undefined) return args.fallback
  if (!Number.isInteger(args.value) || args.value <= 0)
    throw new Error(`the MCP ${args.name} must be a positive whole number of milliseconds`)
  return args.value
}

export const mcpPlugin = async (options: McpPluginOptions): Promise<McpPlugin> => {
  const servers = serverNamesOf(options.servers ?? [])
  const clients = Object.entries(options.clients ?? {})
  const tools = Object.entries(options.tools ?? {})
  for (const [name] of clients) nameOf({ name, kind: 'client' })
  for (const [name] of tools) nameOf({ name, kind: 'tool set' })
  uniqueNamesOf([
    ...servers.map((server) => server.name),
    ...clients.map(([name]) => name),
    ...tools.map(([name]) => name),
  ])

  const connectTimeoutMs = positiveOf({
    value: options.connectTimeoutMs,
    fallback: CONNECT_TIMEOUT_MS,
    name: 'connectTimeoutMs',
  })
  const callTimeoutMs = positiveOf({
    value: options.callTimeoutMs,
    fallback: CALL_TIMEOUT_MS,
    name: 'callTimeoutMs',
  })
  const protocolVersionDiscovery = options.protocolVersionDiscovery ?? false
  const sdk = await loadMcp()
  const connections: Connection[] = []
  let plugin: Plugin
  try {
    for (const server of servers)
      connections.push(
        await connectOf({ sdk, server, connectTimeoutMs, callTimeoutMs, protocolVersionDiscovery }),
      )
    for (const [name, client] of clients)
      connections.push(await adoptOf({ name, client, connectTimeoutMs, callTimeoutMs }))
    for (const [name, toolSet] of tools)
      connections.push(toolSetOf({ name, tools: toolSet, callTimeoutMs }))
    const toolDefinitions = toolsOfConnections(connections)
    plugin = defineSdkPlugin({
      name: 'mcp',
      tools: () => toolDefinitions,
      prompts: promptsOf(connections),
    })
  } catch (error) {
    await closeOf(connections)
    throw error
  }

  let closing: Promise<void> | undefined
  return { ...plugin, close: () => (closing ??= closeOf(connections)) }
}
