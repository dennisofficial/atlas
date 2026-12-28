import { mcpServerTitleOf } from '@dltech/atlas-core'
import type { SessionMcpTask } from '@dltech/atlas-protocol'

export type McpTaskRow = {
  id: string
  server: string
  serverKey: string
  tool: string
  statusMessage?: string | undefined
  startedAt: string
}

const newestFirst = (left: SessionMcpTask, right: SessionMcpTask): number =>
  right.startedAt.localeCompare(left.startedAt)

export const mcpTaskRowOf = (task: SessionMcpTask): McpTaskRow => ({
  id: task.id,
  server: mcpServerTitleOf(task.server),
  serverKey: task.server,
  tool: task.tool,
  startedAt: task.startedAt,
  ...(task.statusMessage === undefined ? {} : { statusMessage: task.statusMessage }),
})

export const orderedMcpTaskRows = (tasks: readonly SessionMcpTask[]): readonly McpTaskRow[] =>
  [...tasks].sort(newestFirst).map(mcpTaskRowOf)
