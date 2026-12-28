import {
  EMcpTaskStop,
  elapsedLabelOf,
  type McpTaskRow,
  type McpTaskStopView,
  mcpTaskStopViewOf,
} from '@dltech/atlas-session-details'

export type McpTaskRowView = {
  id: string
  tool: string
  server: string
  statusMessage: string | undefined
  elapsed: string | null
  stop: McpTaskStopView
}

export const mcpTaskRowViewOf = (args: {
  row: McpTaskRow
  state: EMcpTaskStop
  now: number
}): McpTaskRowView => ({
  id: args.row.id,
  tool: args.row.tool,
  server: args.row.server,
  statusMessage: args.row.statusMessage,
  elapsed: elapsedLabelOf({ startedAt: args.row.startedAt, now: args.now }),
  stop: mcpTaskStopViewOf(args.state),
})

export const mcpTaskStopLabelOf = (view: McpTaskRowView): string =>
  `${view.stop.busy ? 'Stopping' : 'Stop'} ${view.tool} on ${view.server}`
