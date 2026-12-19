import type { Plugin } from '@dltech/atlas-plugin-sdk'

export type McpHttpTransport = {
  kind: 'http'
  url: string
  headers?: Readonly<Record<string, string>> | undefined
}

export type McpStdioTransport = {
  kind: 'stdio'
  command: string
  args?: readonly string[] | undefined
  env?: Readonly<Record<string, string>> | undefined
  cwd?: string | undefined
}

export type McpTransport = McpHttpTransport | McpStdioTransport

export type McpServer = {
  name: string
  transport: McpTransport
}

/** A connected MCP client, as `createMCPClient` returns one. The plugin reads its tools, its instructions and closes it. */
export type McpClient = {
  readonly instructions?: string | undefined
  tools(): Promise<Readonly<Record<string, unknown>>>
  close(): Promise<void>
}

export type McpPluginOptions = {
  servers?: readonly McpServer[] | undefined
  clients?: Readonly<Record<string, McpClient>> | undefined
  tools?: Readonly<Record<string, Readonly<Record<string, unknown>>>> | undefined
  connectTimeoutMs?: number | undefined
  callTimeoutMs?: number | undefined
  protocolVersionDiscovery?: boolean | undefined
}

export type McpPlugin = Plugin & { close(): Promise<void> }
