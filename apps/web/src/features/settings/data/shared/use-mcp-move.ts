'use client'

import { useQueryClient } from '@tanstack/react-query'
import { useMemo } from 'react'
import { toast } from 'sonner'

import {
  mcpMoveBranchesOf,
  mcpServerMoveInputOf,
  type McpMoveBranch,
  type McpMoveTarget,
  type McpScope,
} from '@dltech/atlas-client/settings'
import { mcpServerTitleOf } from '@dltech/atlas-core'

import { api, cloudCall } from '@/lib/api-client'

import { useGrantMoveTargets } from '../../parts/access/use-move-targets'

export type McpMove = {
  branches: readonly McpMoveBranch[]
  move: (args: { name: string; target: McpMoveTarget }) => Promise<void>
}

const MCP_QUERY_KEY = /^(personal-mcp$|mcp:|mcp-layers:|mcp-oauth:)/

export const isMcpQueryKey = (queryKey: readonly unknown[]): boolean =>
  typeof queryKey[0] === 'string' && MCP_QUERY_KEY.test(queryKey[0])

export function useMcpMove(scope: McpScope): McpMove {
  const client = useQueryClient()
  const { groups, projects } = useGrantMoveTargets()
  const id = scope.kind === 'user' ? null : scope.id
  const branches = useMemo(
    () => mcpMoveBranchesOf({ scope, groups, projects }),
    [scope.kind, id, groups, projects],
  )
  const move: McpMove['move'] = async ({ name, target }) => {
    const title = mcpServerTitleOf(name)
    const progress = toast.loading(`Moving ${title} to ${target.name}`)
    try {
      await cloudCall(
        api.mcpServers.move.mutate(mcpServerMoveInputOf({ name, scope, target: target.scope })),
      )
      await client.invalidateQueries({ predicate: (query) => isMcpQueryKey(query.queryKey) })
      toast.success(`Moved ${title} to ${target.name}`, { id: progress })
    } catch (error) {
      toast.error(error instanceof Error ? error.message : `Could not move ${title}`, {
        id: progress,
      })
    }
  }
  return { branches, move }
}
