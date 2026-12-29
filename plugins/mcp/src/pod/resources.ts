import {
  latestResourceIn,
  RESOURCES_VIEW,
  type EDefinitionOrigin,
  type EventDraft,
  type PluginEventBody,
  type ResourcesViewState,
} from '@dltech/atlas-core'
import {
  ECloudSetting,
  type PluginPodContext,
  type PodMcpIcon,
  type PodMcpServerInfo,
  type PodResource,
} from '@dltech/atlas-plugin-sdk'

import {
  MCP_INSTRUCTIONS_VIEW,
  type LoadedMcpEntry,
  type MergedMcp,
  type OfferedInstructionsState,
} from '../core'
import { connectOf, releaseClient, runsInSandbox, withCeiling, type McpOpen } from './clients'
import { loadMcpConfig, type McpConfigPort } from './config'
import { modernAttemptOf } from './connect-modern'
import { mcpInstructionsDraftsOf } from './instructions'
import type { McpModernServer } from './modern'
import { mcpRosterDraftsOf, rowsOf } from './roster'
import { configHashOf, configuredServerOf } from './sanitize'
import type { McpSignInBook } from './sign-in-book'
import {
  EMcpServerStatus,
  hashOfServers,
  mcpConfigSnapshotSchema,
  mcpToolsSnapshotSchema,
  type McpConfigSnapshot,
  type McpServerTools,
  type McpToolsSnapshot,
} from './snapshot'

export const ICON_TIMEOUT_MS = 5_000

export const MCP_CONFIG = 'mcp-config'

export const MCP_TOOLS = 'mcp-tools'

const MCP_ANNOUNCED_TYPES = [
  'mcp-server-changed',
  'mcp-server-removed',
  'context-loaded',
  'mcp-sign-in-resolved',
] as const

export const resolveMcpServers = async (args: {
  ctx: PluginPodContext
  config: McpConfigPort
}): Promise<MergedMcp> =>
  loadMcpConfig({ cloud: await args.config.read({ sessionId: args.ctx.sessionId }) })

const releaseOf = async (opened: McpOpen): Promise<void> => {
  if (opened.client === null) return
  await releaseClient(opened.client)
}

export const mcpConfigResource = (args: {
  config: McpConfigPort
}): PodResource<McpConfigSnapshot> => ({
  name: MCP_CONFIG,
  schema: mcpConfigSnapshotSchema,
  cloud: [ECloudSetting.McpServers],
  load: async ({ ctx }) => {
    const merged = await resolveMcpServers({ ctx, config: args.config })
    const servers = merged.servers.map(configuredServerOf)
    return {
      servers,
      rejections: merged.rejections,
      hash: hashOfServers(servers.map((server) => server.configHash)),
    }
  },
})

const previousToolsOf = (ctx: PluginPodContext): McpToolsSnapshot | undefined => {
  const latest = latestResourceIn({
    state: ctx.view<ResourcesViewState>(RESOURCES_VIEW),
    resource: MCP_TOOLS,
  })
  if (latest === undefined) return undefined
  const parsed = mcpToolsSnapshotSchema.safeParse(latest.value)
  return parsed.success ? parsed.data : undefined
}

const keptOf = (args: {
  previous: McpToolsSnapshot | undefined
  name: string
  configHash: string
}): McpServerTools | undefined =>
  (args.previous?.servers ?? []).find(
    (server) => server.name === args.name && server.configHash === args.configHash,
  )

const carriedOf = (args: {
  previous: McpToolsSnapshot | undefined
  name: string
  configHash: string
  opened: McpOpen
}): McpServerTools | undefined => {
  if (!args.opened.transient) return undefined
  const kept = keptOf(args)
  if (kept === undefined) return undefined
  if (!args.opened.retry && kept.status !== EMcpServerStatus.Connected) return undefined
  return { ...kept, retry: true }
}

const askedIconOf = async (args: {
  ctx: PluginPodContext
  name: string
  layer: EDefinitionOrigin
  url: string | undefined
  serverInfo: PodMcpServerInfo | undefined
  timeoutMs: number
}): Promise<PodMcpIcon | undefined> => {
  try {
    return await withCeiling({
      ms: args.timeoutMs,
      message: `the icon lookup for '${args.name}' timed out`,
      run: () =>
        args.ctx.control.mcp.icon({
          name: args.name,
          layer: args.layer,
          ...(args.url === undefined ? {} : { url: args.url }),
          ...(args.serverInfo === undefined ? {} : { serverInfo: args.serverInfo }),
        }),
    })
  } catch {
    return undefined
  }
}

const identityOf = async (args: {
  ctx: PluginPodContext
  entry: LoadedMcpEntry
  opened: McpOpen
  kept: McpServerTools | undefined
  iconTimeoutMs: number
}): Promise<{ serverInfo?: PodMcpServerInfo; icon?: PodMcpIcon }> => {
  const serverInfo = args.opened.serverInfo ?? args.kept?.serverInfo
  const transport = args.entry.transport
  const asked = await askedIconOf({
    ctx: args.ctx,
    name: args.entry.name,
    layer: args.entry.origin,
    url: transport?.kind === 'http' ? transport.url : undefined,
    serverInfo,
    timeoutMs: args.iconTimeoutMs,
  })
  const icon = asked ?? args.kept?.icon
  return {
    ...(serverInfo === undefined ? {} : { serverInfo }),
    ...(icon === undefined ? {} : { icon }),
  }
}

const modernOpenOf = (server: McpModernServer): McpOpen => ({
  client: null,
  status: EMcpServerStatus.Connected,
  tools: server.tools,
  instructions: server.instructions,
  serverInfo: server.serverInfo,
  reason: undefined,
  retry: false,
  transient: false,
})

const signInOpenOf = (reason: string): McpOpen => ({
  client: null,
  status: EMcpServerStatus.NeedsAuth,
  tools: [],
  instructions: undefined,
  serverInfo: undefined,
  reason,
  retry: false,
  transient: false,
})

const rowOf = async (args: {
  ctx: PluginPodContext
  entry: LoadedMcpEntry
  configHash: string
  previous: McpToolsSnapshot | undefined
  opened: McpOpen
  iconTimeoutMs: number
}): Promise<McpServerTools> => {
  const carried = carriedOf({
    previous: args.previous,
    name: args.entry.name,
    configHash: args.configHash,
    opened: args.opened,
  })
  if (carried !== undefined) return carried
  const identity = await identityOf({
    ctx: args.ctx,
    entry: args.entry,
    opened: args.opened,
    iconTimeoutMs: args.iconTimeoutMs,
    kept: keptOf({
      previous: args.previous,
      name: args.entry.name,
      configHash: args.configHash,
    }),
  })
  return {
    name: args.entry.name,
    origin: args.entry.origin,
    transportKind: args.entry.transport?.kind ?? null,
    configHash: args.configHash,
    status: args.opened.status,
    tools: args.opened.tools,
    ...(args.opened.reason === undefined ? {} : { reason: args.opened.reason }),
    ...(args.opened.instructions === undefined ? {} : { instructions: args.opened.instructions }),
    ...identity,
    ...(args.opened.retry ? { retry: true } : {}),
  }
}

export const mcpToolsResource = (args: {
  config: McpConfigPort
  connectTimeoutMs: number
  iconTimeoutMs?: number
  signIns: McpSignInBook
}): PodResource<McpToolsSnapshot> => ({
  name: MCP_TOOLS,
  schema: mcpToolsSnapshotSchema,
  cloud: [ECloudSetting.McpServers],
  background: true,
  awaitsCloudChange: true,
  announces: MCP_ANNOUNCED_TYPES,
  stale: (value) => value.servers.some((server) => server.retry === true),
  announce: (value, ctx): readonly (EventDraft | PluginEventBody)[] => {
    const rows = rowsOf(value)
    const previous = previousToolsOf(ctx)
    return [
      ...mcpRosterDraftsOf({ previous: rowsOf(previous), next: rows }),
      ...mcpInstructionsDraftsOf({
        offered: ctx.view<OfferedInstructionsState>(MCP_INSTRUCTIONS_VIEW),
        servers: value.servers,
      }),
      ...args.signIns.resolutionsOf({ sessionId: ctx.sessionId, rows, now: Date.now() }),
    ]
  },
  load: async ({ ctx, directory, sandboxReady }) => {
    const merged = await resolveMcpServers({ ctx, config: args.config })
    const previous = previousToolsOf(ctx)
    const servers = await Promise.all(
      merged.servers.map(async (entry): Promise<McpServerTools> => {
        const configHash = configHashOf(entry)
        const iconTimeoutMs = args.iconTimeoutMs ?? ICON_TIMEOUT_MS
        const modern = await modernAttemptOf({ ctx, entry, timeoutMs: args.connectTimeoutMs })
        if (modern.kind === 'sign-in') {
          return await rowOf({
            ctx,
            entry,
            configHash,
            previous,
            opened: signInOpenOf(modern.reason),
            iconTimeoutMs,
          })
        }
        if (modern.kind === 'modern' && modern.server.discover !== undefined) {
          const row = await rowOf({
            ctx,
            entry,
            configHash,
            previous,
            opened: modernOpenOf(modern.server),
            iconTimeoutMs,
          })
          return {
            ...row,
            transportKind: 'http',
            protocol: 'modern',
            discover: modern.server.discover,
          }
        }
        if (runsInSandbox(entry)) await sandboxReady
        const opened = await connectOf({
          ctx,
          entry,
          timeoutMs: args.connectTimeoutMs,
        })
        await releaseOf(opened)
        return await rowOf({ ctx, entry, configHash, previous, opened, iconTimeoutMs })
      }),
    )
    return {
      configHash: hashOfServers(servers.map((server) => server.configHash)),
      directory,
      servers,
    }
  },
})
