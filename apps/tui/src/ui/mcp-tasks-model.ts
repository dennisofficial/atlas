import type { EMcpTaskStop, McpTaskRow } from '@dltech/atlas-client/session'

export type McpTaskView = {
  row: McpTaskRow
  stop: EMcpTaskStop
}

export const elapsedOfTask = (args: { row: McpTaskRow; now: number }): number | null => {
  const started = Date.parse(args.row.startedAt)
  if (Number.isNaN(started)) return null
  return Math.max(0, args.now - started)
}
