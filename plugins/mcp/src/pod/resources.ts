import {
  latestResourceIn,
  RESOURCES_VIEW,
  type EventDraft,
  type PluginEventBody,
  type ResourcesViewState,
} from '@dltech/atlas-core'
import {
  ECloudSetting,
  readResource,
  type PluginPodContext,
  type PodResource,
} from '@dltech/atlas-plugin-sdk'

import { MCP_INSTRUCTIONS_VIEW, type MergedMcp, type OfferedInstructionsState } from '../core'
import { connectOf, serverIdOf, type McpOpen } from './clients'
import { loadMcpConfig, type McpConfigPort } from './config'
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
import { StdioClient } from './stdio'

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
  const client = opened.client
  if (client === null) return
  if (client instanceof StdioClient) {
    client.detach()
    return
  }
  await client.close().catch(() => undefined)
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

const carriedOf = (args: {
  previous: McpToolsSnapshot | undefined
  name: string
  configHash: string
}): McpServerTools | undefined => {
  const kept = (args.previous?.servers ?? []).find(
    (server) => server.name === args.name && server.configHash === args.configHash,
  )
  return kept === undefined ? undefined : { ...kept, retry: true }
}

export const mcpToolsResource = (args: {
  config: McpConfigPort
  connectTimeoutMs: number
  signIns: McpSignInBook
}): PodResource<McpToolsSnapshot> => ({
  name: MCP_TOOLS,
  schema: mcpToolsSnapshotSchema,
  cloud: [ECloudSetting.McpServers],
  background: true,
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
        const opened = await connectOf({
          ctx,
          entry,
          timeoutMs: args.connectTimeoutMs,
        })
        await releaseOf(opened)
        const configHash = configHashOf(entry)
        const kept = opened.retry
          ? carriedOf({ previous, name: entry.name, configHash })
          : undefined
        if (kept !== undefined) return kept
        return {
          name: entry.name,
          origin: entry.origin,
          transportKind: entry.transport?.kind ?? null,
          configHash,
          status: opened.status,
          tools: opened.tools,
          ...(opened.reason === undefined ? {} : { reason: opened.reason }),
          ...(opened.instructions === undefined ? {} : { instructions: opened.instructions }),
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

export const toolsSnapshotOf = (args: {
  ctx: PluginPodContext
  resource: PodResource<McpToolsSnapshot>
}): McpToolsSnapshot | undefined => readResource(args)

export const connectedServersOf = (
  snapshot: McpToolsSnapshot | undefined,
): readonly McpServerTools[] =>
  (snapshot?.servers ?? []).filter((server) => server.status === EMcpServerStatus.Connected)

export const serverIdFor = (args: { ctx: PluginPodContext; name: string }): string =>
  serverIdOf({ sessionId: args.ctx.sessionId, name: args.name })
