import { messageOf } from '@dltech/atlas-core'
import {
  EMcpToken,
  MacOfflineError,
  type McpToken,
  type PluginPodContext,
  type PodMcpServerInfo,
} from '@dltech/atlas-plugin-sdk'

import type { LoadedMcpEntry } from '../core'
import { HttpClient, type McpTokenSource } from './http'
import { ProxyClient } from './proxy'
import { specHashOf } from './sanitize'
import { EMcpServerStatus } from './snapshot'
import { StdioClient } from './stdio'
import {
  McpTransportError,
  McpUnauthorizedError,
  McpUnavailableError,
  type McpToolInfo,
  type McpTransportClient,
} from './types'

export const CONNECT_TIMEOUT_MS = 30_000

const ID_DISALLOWED = /[^A-Za-z0-9_.:-]/g

export const serverIdOf = (args: { sessionId: string; name: string }): string =>
  `${args.sessionId}.${args.name}`.replace(ID_DISALLOWED, '-')

export const reasonOf = (error: unknown): string =>
  error instanceof McpTransportError
    ? [error.message, ...error.stderr].join('\n').trim()
    : messageOf(error)

export const withCeiling = async <T>(args: {
  ms: number
  message: string
  run: () => Promise<T>
}): Promise<T> => {
  let timer: ReturnType<typeof setTimeout> | undefined
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new McpTransportError(args.message)), args.ms)
  })
  try {
    return await Promise.race([args.run(), timeout])
  } finally {
    clearTimeout(timer)
  }
}

export const mcpTokenOf = async (args: {
  ctx: PluginPodContext
  entry: LoadedMcpEntry
  url: string
}): Promise<McpToken> => {
  try {
    return await args.ctx.control.mcp.token({
      name: args.entry.name,
      url: args.url,
    })
  } catch (error) {
    return { kind: EMcpToken.Unavailable, reason: messageOf(error) }
  }
}

export const firstThen = (args: {
  first: McpToken | undefined
  again: McpTokenSource
}): McpTokenSource => {
  let next = args.first
  return async () => {
    const token = next ?? (await args.again())
    next = undefined
    return token
  }
}

export const entryTokenSourceOf = (args: {
  ctx: PluginPodContext
  entry: LoadedMcpEntry
  url: string
}): McpTokenSource => {
  const accessToken = args.entry.accessToken
  return firstThen({
    first: accessToken === undefined ? undefined : { kind: EMcpToken.Granted, accessToken },
    again: async () => await mcpTokenOf(args),
  })
}

export type McpOpened = { client: McpTransportClient | null } | { blocked: string }

export const runsInSandbox = (entry: LoadedMcpEntry): boolean =>
  entry.transport?.kind === 'stdio' && entry.proxy !== true

export const openClient = async (args: {
  ctx: PluginPodContext
  entry: LoadedMcpEntry
  onExit?: (reason: string) => void
}): Promise<McpOpened> => {
  const { entry, ctx } = args
  const transport = entry.transport
  if (transport === undefined) return { client: null }
  if (entry.proxy === true) {
    return {
      client: new ProxyClient({
        control: ctx.control.mcp,
        serverId: entry.name,
        transport,
        ...(args.onExit === undefined ? {} : { onClosed: args.onExit }),
      }),
    }
  }
  if (transport.kind === 'http') {
    const url = transport.url
    const connectToken: McpToken =
      entry.accessToken === undefined
        ? await mcpTokenOf({ ctx, entry, url })
        : { kind: EMcpToken.Granted, accessToken: entry.accessToken }
    if (connectToken.kind === EMcpToken.Unavailable) return { blocked: connectToken.reason }
    return {
      client: new HttpClient({
        serverId: entry.name,
        transport,
        token: firstThen({
          first: connectToken,
          again: async () => await mcpTokenOf({ ctx, entry, url }),
        }),
      }),
    }
  }
  return {
    client: new StdioClient({
      ctx,
      serverId: serverIdOf({ sessionId: ctx.sessionId, name: entry.name }),
      transport,
      specHash: specHashOf(entry),
      ...(args.onExit === undefined ? {} : { onExit: args.onExit }),
    }),
  }
}

export type McpOpen = {
  client: McpTransportClient | null
  status: EMcpServerStatus
  tools: readonly McpToolInfo[]
  instructions: string | undefined
  serverInfo: PodMcpServerInfo | undefined
  reason: string | undefined
  retry: boolean
  transient: boolean
}

export const connectOf = async (args: {
  ctx: PluginPodContext
  entry: LoadedMcpEntry
  timeoutMs: number
  onExit?: (reason: string) => void
}): Promise<McpOpen> => {
  const opened = await openClient({
    ctx: args.ctx,
    entry: args.entry,
    ...(args.onExit === undefined ? {} : { onExit: args.onExit }),
  })
  if ('blocked' in opened) {
    return {
      client: null,
      status: EMcpServerStatus.Unavailable,
      tools: [],
      instructions: undefined,
      serverInfo: undefined,
      reason: opened.blocked,
      retry: true,
      transient: true,
    }
  }
  const client = opened.client
  if (client === null) {
    return {
      client,
      status: EMcpServerStatus.Failed,
      tools: [],
      instructions: undefined,
      serverInfo: undefined,
      reason: 'the server has no transport',
      retry: false,
      transient: false,
    }
  }
  try {
    const connection = await withCeiling({
      ms: args.timeoutMs,
      message: `the '${args.entry.name}' MCP server did not answer initialize within ${args.timeoutMs} ms`,
      run: () => client.connect(),
    })
    return {
      client,
      status: EMcpServerStatus.Connected,
      tools: connection.tools,
      instructions: connection.instructions,
      serverInfo: connection.serverInfo,
      reason: undefined,
      retry: false,
      transient: false,
    }
  } catch (error) {
    await client.close().catch(() => undefined)
    const signedOut = error instanceof McpUnauthorizedError
    return {
      client,
      status:
        error instanceof MacOfflineError
          ? EMcpServerStatus.Unavailable
          : signedOut
            ? EMcpServerStatus.NeedsAuth
            : EMcpServerStatus.Failed,
      tools: [],
      instructions: undefined,
      serverInfo: undefined,
      reason: reasonOf(error),
      retry: false,
      transient: !signedOut,
    }
  }
}

export const releaseClient = async (client: McpTransportClient): Promise<void> => {
  if (client instanceof StdioClient) {
    client.detach()
    return
  }
  await client.close().catch(() => undefined)
}

const grantKeyOf = (entry: LoadedMcpEntry): string =>
  JSON.stringify([specHashOf(entry), entry.accessToken ?? null])

type HeldClient = { grant: string; opening: Promise<McpTransportClient> }

export class McpClients {
  private readonly byCtx = new WeakMap<PluginPodContext, Map<string, HeldClient>>()

  constructor(private readonly args: { timeoutMs?: number | undefined } = {}) {}

  async clientFor(
    entryOf: () => Promise<LoadedMcpEntry>,
    ctx: PluginPodContext,
  ): Promise<McpTransportClient> {
    const held = this.byCtx.get(ctx) ?? new Map<string, HeldClient>()
    this.byCtx.set(ctx, held)
    const entry = await entryOf()
    const grant = grantKeyOf(entry)
    const kept = held.get(entry.name)
    if (kept?.grant === grant) return await kept.opening
    if (kept !== undefined) void kept.opening.then(releaseClient, () => undefined)
    const opening = this.open(ctx, entry)
    const holding: HeldClient = { grant, opening }
    held.set(entry.name, holding)
    try {
      return await opening
    } catch (error) {
      if (held.get(entry.name) === holding) held.delete(entry.name)
      throw error
    }
  }

  private async open(ctx: PluginPodContext, entry: LoadedMcpEntry): Promise<McpTransportClient> {
    const opened = await connectOf({
      ctx,
      entry,
      timeoutMs: this.args.timeoutMs ?? CONNECT_TIMEOUT_MS,
    })
    if (opened.retry)
      throw new McpUnavailableError(
        opened.reason ?? `the '${entry.name}' MCP server is unavailable for now`,
      )
    if (opened.transient)
      throw new McpUnavailableError(
        `the '${entry.name}' MCP server is unreachable right now, so the call did not run: ${opened.reason ?? 'no reason given'}. Retry shortly`,
      )
    if (opened.client === null || opened.status !== EMcpServerStatus.Connected) {
      throw new McpTransportError(
        opened.reason ?? `the '${entry.name}' MCP server is not connected`,
      )
    }
    return opened.client
  }
}
