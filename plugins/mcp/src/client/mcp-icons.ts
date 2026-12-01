import { pluginViewOf } from '@dltech/atlas-client/stream'

import { MCP_VIEW } from '../core/roster'
import { mcpServerRowsSchema, type McpServerIcon } from '../core/row'

export const mcpIconsOfView = (
  views: Readonly<Record<string, unknown>>,
): ReadonlyMap<string, McpServerIcon> => {
  const icons = new Map<string, McpServerIcon>()
  for (const row of pluginViewOf({ views, name: MCP_VIEW, schema: mcpServerRowsSchema }) ?? []) {
    if (row.icon !== undefined) icons.set(row.name, row.icon)
  }
  return icons
}

export const sameMcpIcons = (
  left: ReadonlyMap<string, McpServerIcon>,
  right: ReadonlyMap<string, McpServerIcon>,
): boolean => {
  if (left.size !== right.size) return false
  for (const [name, icon] of left) {
    const other = right.get(name)
    if (other === undefined) return false
    if (other.light !== icon.light || other.dark !== icon.dark) return false
    if (other.lightEdge !== icon.lightEdge || other.darkEdge !== icon.darkEdge) return false
  }
  return true
}
