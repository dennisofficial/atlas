import type { ToolDefinition } from '@dltech/atlas-core'

import { McpBridgeTool, type McpCallOutcome } from './bridge-tool'
import type { ResultSaver } from './full-result'
import { EMcpServerStatus, type McpToolsSnapshot } from './snapshot'

export type { McpToolsSnapshot } from './snapshot'

export type PodTaskRecord = (args: {
  server: string
  threadId: string
  toolCallId: string
  tool: string
  serverTaskId: string
  pollIntervalMs: number | undefined
}) => Promise<{ ok: true } | { ok: false; reason: string }>

export const bridgeToolsOf = (args: {
  snapshot: McpToolsSnapshot | undefined
  call(
    server: string,
    call: { tool: string; input: unknown; signal?: AbortSignal | undefined },
  ): Promise<McpCallOutcome>
  recordTask?: PodTaskRecord | undefined
  save?: ResultSaver | undefined
}): readonly ToolDefinition[] => {
  const recordTask = args.recordTask
  return (args.snapshot?.servers ?? [])
    .filter((server) => server.status === EMcpServerStatus.Connected)
    .flatMap((server) =>
      server.tools.map(
        (info) =>
          new McpBridgeTool({
            server: server.name,
            info,
            caller: () => ({
              name: server.name,
              call: (call) => args.call(server.name, call),
              ...(recordTask === undefined
                ? {}
                : { recordTask: (record) => recordTask({ server: server.name, ...record }) }),
              save: args.save,
            }),
          }),
      ),
    )
}
