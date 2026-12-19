import type { ToolDefinition } from '@dltech/atlas-core'

import { SDK_VERSION } from '../sdk-version'
import type { McpSdk } from './load'
import { toolsOf, type McpToolEntry } from './tool'
import type { McpClient, McpServer } from './types'

export const CONNECT_TIMEOUT_MS = 30_000

const CLOSE_TIMEOUT_MS = 5_000

export type Connection = {
  server: string
  entries: readonly McpToolEntry[]
  instructions: string | undefined
  release(): Promise<void>
}

export const messageOf = (error: unknown): string =>
  error instanceof Error ? error.message : String(error)

export const redactOf = (args: { text: string; url: string | undefined }): string =>
  args.url === undefined ? args.text : args.text.split(args.url).join('the server URL')

const withCeiling = async <T>(args: {
  ms: number
  run: () => Promise<T>
  reason: string
}): Promise<T> => {
  let timer: ReturnType<typeof setTimeout> | undefined
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(args.reason)), args.ms)
  })
  try {
    return await Promise.race([args.run(), timeout])
  } finally {
    clearTimeout(timer)
  }
}

const releaseOf = async (client: McpClient): Promise<void> => {
  await withCeiling({
    ms: CLOSE_TIMEOUT_MS,
    reason: 'the cleanup timed out',
    run: () => client.close(),
  }).catch(() => undefined)
}

const entryOf = async (args: {
  server: string
  client: McpClient
  callTimeoutMs: number
  connectTimeoutMs: number
  redact: (text: string) => string
}): Promise<McpToolEntry> => ({
  server: args.server,
  tools: await withCeiling({
    ms: args.connectTimeoutMs,
    reason: 'listing its tools timed out',
    run: () => args.client.tools(),
  }),
  callTimeoutMs: args.callTimeoutMs,
  state: { closed: false },
  redact: args.redact,
})

const transportOf = (args: { sdk: McpSdk; server: McpServer }) => {
  const transport = args.server.transport
  if (transport.kind === 'stdio')
    return new args.sdk.StdioMCPTransport({
      command: transport.command,
      ...(transport.args === undefined ? {} : { args: [...transport.args] }),
      env: { ...transport.env },
      ...(transport.cwd === undefined ? {} : { cwd: transport.cwd }),
    })
  return {
    type: 'http' as const,
    url: transport.url,
    ...(transport.headers === undefined ? {} : { headers: { ...transport.headers } }),
  }
}

export const adoptOf = async (args: {
  name: string
  client: McpClient
  callTimeoutMs: number
  connectTimeoutMs: number
}): Promise<Connection> => {
  try {
    const entry = await entryOf({
      server: args.name,
      client: args.client,
      callTimeoutMs: args.callTimeoutMs,
      connectTimeoutMs: args.connectTimeoutMs,
      redact: (text) => text,
    })
    return {
      server: args.name,
      entries: [entry],
      instructions: args.client.instructions,
      release: () => releaseOf(args.client),
    }
  } catch (error) {
    await releaseOf(args.client)
    throw new Error(`the '${args.name}' MCP client could not be used: ${messageOf(error)}`, {
      cause: error,
    })
  }
}

export const connectOf = async (args: {
  sdk: McpSdk
  server: McpServer
  connectTimeoutMs: number
  callTimeoutMs: number
  protocolVersionDiscovery: boolean
}): Promise<Connection> => {
  const url = args.server.transport.kind === 'http' ? args.server.transport.url : undefined
  const redact = (text: string): string => redactOf({ text, url })
  const holder: { client: McpClient | undefined } = { client: undefined }
  try {
    const created = await args.sdk.createMCPClient({
      transport: transportOf({ sdk: args.sdk, server: args.server }),
      clientName: 'atlas-sdk',
      version: SDK_VERSION,
      initializationOptions: { timeout: args.connectTimeoutMs },
      protocolVersionDiscovery: args.protocolVersionDiscovery,
    })
    holder.client = created
    const entry = await entryOf({
      server: args.server.name,
      client: created,
      callTimeoutMs: args.callTimeoutMs,
      connectTimeoutMs: args.connectTimeoutMs,
      redact,
    })
    return {
      server: args.server.name,
      entries: [entry],
      instructions: created.instructions,
      release: () => releaseOf(created),
    }
  } catch (error) {
    if (holder.client !== undefined) await releaseOf(holder.client)
    throw new Error(
      `the '${args.server.name}' MCP server could not be started: ${redact(messageOf(error))}`,
      { cause: error },
    )
  }
}

export const toolSetOf = (args: {
  name: string
  tools: Readonly<Record<string, unknown>>
  callTimeoutMs: number
}): Connection => ({
  server: args.name,
  entries: [
    {
      server: args.name,
      tools: args.tools,
      callTimeoutMs: args.callTimeoutMs,
      state: { closed: false },
      redact: (text) => text,
    },
  ],
  instructions: undefined,
  release: async () => undefined,
})

export const closeOf = async (connections: readonly Connection[]): Promise<void> => {
  await Promise.all(
    connections.map(async (connection) => {
      for (const entry of connection.entries) entry.state.closed = true
      await connection.release()
    }),
  )
}

export const toolsOfConnections = (connections: readonly Connection[]): readonly ToolDefinition[] =>
  toolsOf(connections.flatMap((connection) => connection.entries))
