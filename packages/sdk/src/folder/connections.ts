import { join } from 'node:path'

import type { McpServer } from '../mcp'
import { importDefault, moduleFilesIn } from './files'

export const CONNECTIONS_DIRECTORY = 'connections'

export type McpConnectionConfig = {
  /** The MCP server's Streamable HTTP endpoint. */
  url: string
  /** Headers sent on every request, for example an API key header. */
  headers?: Readonly<Record<string, string>> | undefined
}

export const defineMcpClientConnection = (config: McpConnectionConfig): McpConnectionConfig =>
  config

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null

const headersOf = (value: unknown, path: string): Readonly<Record<string, string>> | undefined => {
  if (value === undefined) return undefined
  if (!isRecord(value) || Object.values(value).some((header) => typeof header !== 'string'))
    throw new Error(`${path} has headers that are not a record of strings`)
  return value as Readonly<Record<string, string>>
}

const serverOf = (args: { name: string; value: unknown; path: string }): McpServer => {
  if (!isRecord(args.value) || typeof args.value['url'] !== 'string' || args.value['url'] === '')
    throw new Error(`${args.path} must default-export defineMcpClientConnection({ url })`)
  const headers = headersOf(args.value['headers'], args.path)
  return {
    name: args.name,
    transport: {
      kind: 'http',
      url: args.value['url'],
      ...(headers === undefined ? {} : { headers }),
    },
  }
}

export const readConnections = async (directory: string): Promise<readonly McpServer[]> => {
  const files = await moduleFilesIn(join(directory, CONNECTIONS_DIRECTORY))
  return Promise.all(
    files.map(async (file) =>
      serverOf({ name: file.name, value: await importDefault(file.path), path: file.path }),
    ),
  )
}
