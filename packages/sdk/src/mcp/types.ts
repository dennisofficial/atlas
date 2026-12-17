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

export type McpPluginOptions = {
  servers: readonly McpServer[]
  connectTimeoutMs?: number | undefined
  callTimeoutMs?: number | undefined
}

export type McpPlugin = Plugin & { close(): Promise<void> }
