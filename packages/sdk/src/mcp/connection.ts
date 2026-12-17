import type { McpToolInfo } from '@dltech/atlas-plugin-mcp/pod'

import { SDK_VERSION } from '../sdk-version'
import type { McpSdk } from './sdk'
import type { McpServer } from './types'

export const CONNECT_TIMEOUT_MS = 30_000

const CLOSE_TIMEOUT_MS = 5_000

const MAX_TOOL_PAGES = 100

type SdkTransport = InstanceType<
  McpSdk['StdioClientTransport'] | McpSdk['StreamableHTTPClientTransport']
>

export type Connection = {
  server: McpServer
  client: InstanceType<McpSdk['Client']>
  tools: readonly McpToolInfo[]
  instructions: string | undefined
  url: string | undefined
  closed: boolean
  release(): Promise<void>
}

export const messageOf = (error: unknown): string =>
  error instanceof Error ? error.message : String(error)

export const redactOf = (args: { text: string; url: string | undefined }): string =>
  args.url === undefined ? args.text : args.text.split(args.url).join('the server URL')

const withCeiling = async <T>(args: { ms: number; run: () => Promise<T> }): Promise<T> => {
  let timer: ReturnType<typeof setTimeout> | undefined
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error('the cleanup timed out')), args.ms)
  })
  try {
    return await Promise.race([args.run(), timeout])
  } finally {
    clearTimeout(timer)
  }
}

const releaseOf = async (args: {
  sdk: McpSdk
  client: InstanceType<McpSdk['Client']>
  transport: SdkTransport
}): Promise<void> => {
  const transport = args.transport
  if (transport instanceof args.sdk.StreamableHTTPClientTransport) {
    await withCeiling({ ms: CLOSE_TIMEOUT_MS, run: () => transport.terminateSession() }).catch(
      () => undefined,
    )
  }
  await args.client.close().catch(() => undefined)
}

const transportOf = (args: { sdk: McpSdk; server: McpServer }): SdkTransport => {
  const transport = args.server.transport
  if (transport.kind === 'stdio') {
    return new args.sdk.StdioClientTransport({
      command: transport.command,
      ...(transport.args === undefined ? {} : { args: [...transport.args] }),
      env: { ...transport.env },
      ...(transport.cwd === undefined ? {} : { cwd: transport.cwd }),
    })
  }
  return new args.sdk.StreamableHTTPClientTransport(new URL(transport.url), {
    ...(transport.headers === undefined
      ? {}
      : { requestInit: { headers: { ...transport.headers } } }),
  })
}

const listAllTools = async (args: {
  client: InstanceType<McpSdk['Client']>
  server: string
  timeoutMs: number
}): Promise<readonly McpToolInfo[]> => {
  const options = { timeout: args.timeoutMs, maxTotalTimeout: args.timeoutMs }
  const tools: McpToolInfo[] = []
  const seen = new Set<string>()
  let cursor: string | undefined
  for (let page = 0; page < MAX_TOOL_PAGES; page += 1) {
    const listed = await args.client.listTools(
      cursor === undefined ? undefined : { cursor },
      options,
    )
    tools.push(...listed.tools)
    const next = listed.nextCursor
    if (!next) return tools
    if (seen.has(next)) throw new Error(`the '${args.server}' MCP server repeated a tools cursor`)
    seen.add(next)
    cursor = next
  }
  throw new Error(
    `the '${args.server}' MCP server returned more than ${MAX_TOOL_PAGES} pages of tools`,
  )
}

export const connectOf = async (args: {
  sdk: McpSdk
  server: McpServer
  connectTimeoutMs: number
}): Promise<Connection> => {
  const transport = transportOf({ sdk: args.sdk, server: args.server })
  const url = args.server.transport.kind === 'http' ? args.server.transport.url : undefined
  const client = new args.sdk.Client({ name: 'atlas-sdk', version: SDK_VERSION })
  const options = { timeout: args.connectTimeoutMs, maxTotalTimeout: args.connectTimeoutMs }
  const release = (): Promise<void> => releaseOf({ sdk: args.sdk, client, transport })
  try {
    await client.connect(transport, options)
    const tools = await listAllTools({
      client,
      server: args.server.name,
      timeoutMs: args.connectTimeoutMs,
    })
    return {
      server: args.server,
      client,
      tools,
      instructions: client.getInstructions(),
      url,
      closed: false,
      release,
    }
  } catch (error) {
    const reason = redactOf({ text: messageOf(error), url })
    await release()
    throw new Error(`the '${args.server.name}' MCP server could not be started: ${reason}`, {
      cause: error,
    })
  }
}

export const closeOf = async (connections: readonly Connection[]): Promise<void> => {
  await Promise.all(
    connections.map(async (connection) => {
      connection.closed = true
      await connection.release()
    }),
  )
}
