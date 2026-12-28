import type { PluginPodContext } from '@dltech/atlas-plugin-sdk'

import type { LoadedMcpEntry } from '../core'
import { mcpTokenOf, withCeiling } from './clients'
import { isUnauthorizedError, modernServerOf, type McpModernServer } from './modern'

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
  try {
    const server = await withCeiling({
      ms: args.timeoutMs,
      message: `the '${args.entry.name}' MCP server did not answer a 2026-07-28 probe within ${args.timeoutMs} ms`,
      run: () =>
        modernServerOf({
          url: transport.url,
          headers: transport.headers,
          token: () => mcpTokenOf({ ctx: args.ctx, entry: args.entry, url: transport.url }),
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
