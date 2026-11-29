import { existsSync, readFileSync } from 'node:fs'

import type { McpCloudRow } from '@dltech/atlas-plugin-mcp/core'
import type { McpConfigPort } from '@dltech/atlas-plugin-mcp/pod'

const rowsOf = (path: string): McpCloudRow[] => {
  if (!existsSync(path)) return []
  const rows: McpCloudRow[] = JSON.parse(readFileSync(path, 'utf8'))
  return rows
}

export const mcpConfigOfRig = (path: string | undefined): { mcpConfig?: McpConfigPort } =>
  path === undefined
    ? {}
    : { mcpConfig: { read: async () => ({ rows: rowsOf(path), rejections: [] }) } }
