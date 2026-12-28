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
import { connectOf, releaseClient, withCeiling, type McpOpen } from './clients'
import { loadMcpConfig, type McpConfigPort } from './config'
import { modernAttemptOf } from './connect-modern'
import { mcpInstructionsDraftsOf } from './instructions'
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
  load: async ({ ctx, directory }) => {
    const merged = await resolveMcpServers({ ctx, config: args.config })
    const previous = previousToolsOf(ctx)
    const servers = await Promise.all(
      merged.servers.map(async (entry): Promise<McpServerTools> => {
        const configHash = configHashOf(entry)
        const modern = await modernAttemptOf({ ctx, entry, timeoutMs: args.connectTimeoutMs })
        if (modern.kind === 'modern' && modern.server.discover !== undefined) {
          return {
            name: entry.name,
            origin: entry.origin,
            transportKind: 'http',
            configHash,
            status: EMcpServerStatus.Connected,
            tools: modern.server.tools,
            ...(modern.server.instructions === undefined
              ? {}
              : { instructions: modern.server.instructions }),
            protocol: 'modern',
            discover: modern.server.discover,
          }
        }
        if (modern.kind === 'sign-in') {
          return {
            name: entry.name,
            origin: entry.origin,
            transportKind: 'http',
            configHash,
            status: EMcpServerStatus.NeedsAuth,
            reason: modern.reason,
            tools: [],
          }
        }
        const opened = await connectOf({
          ctx,
          entry,
          timeoutMs: args.connectTimeoutMs,
        })
        await releaseOf(opened)
        const carried = carriedOf({ previous, name: entry.name, configHash, opened })
        if (carried !== undefined) return carried
        const identity = await identityOf({
          ctx,
          entry,
          opened,
          iconTimeoutMs: args.iconTimeoutMs ?? ICON_TIMEOUT_MS,
          kept: keptOf({ previous, name: entry.name, configHash }),
        })
        return {
          name: entry.name,
          origin: entry.origin,
          transportKind: entry.transport?.kind ?? null,
          configHash,
          status: opened.status,
          tools: opened.tools,
          ...(opened.reason === undefined ? {} : { reason: opened.reason }),
          ...(opened.instructions === undefined ? {} : { instructions: opened.instructions }),
          ...identity,
          ...(opened.retry ? { retry: true } : {}),
        }
      }),
    )
    return {
      configHash: hashOfServers(servers.map((server) => server.configHash)),
      directory,
      servers,
    }
  },
})
