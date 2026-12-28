import type { PluginPodContext } from '@dltech/atlas-plugin-sdk'

import type { LoadedMcpEntry } from '../core'
import { entryTokenSourceOf, withCeiling } from './clients'
import { isUnauthorizedError, modernServerOf, type McpModernServer } from './modern'

export const MCP_PROBE_TIMEOUT_MS = 10_000

export type McpModernAttempt =
  | { kind: 'modern'; server: McpModernServer }
  | { kind: 'sign-in'; reason: string }
  | { kind: 'legacy' }

export const modernAttemptOf = async (args: {
  ctx: PluginPodContext
  entry: LoadedMcpEntry
  timeoutMs: number
}): Promise<McpModernAttempt> => {
  const transport = args.entry.transport
  if (transport?.kind !== 'http' || args.entry.proxy === true) return { kind: 'legacy' }
  const probeTimeoutMs = Math.min(args.timeoutMs, MCP_PROBE_TIMEOUT_MS)
  try {
    const server = await withCeiling({
      ms: probeTimeoutMs,
      message: `the '${args.entry.name}' MCP server did not answer a 2026-07-28 probe within ${probeTimeoutMs} ms`,
      run: () =>
        modernServerOf({
          server: args.entry.name,
          url: transport.url,
          headers: transport.headers,
          token: entryTokenSourceOf({ ctx: args.ctx, entry: args.entry, url: transport.url }),
          timeoutMs: probeTimeoutMs,
        }),
    })
    return { kind: 'modern', server }
  } catch (error) {
    if (isUnauthorizedError(error))
      return {
        kind: 'sign-in',
        reason: `the '${args.entry.name}' MCP server needs a sign-in; call operator_mcp_sign_in to start one`,
      }
    return { kind: 'legacy' }
  }
}
