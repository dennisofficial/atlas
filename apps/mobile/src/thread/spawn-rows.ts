import { isTeammateType } from '@dltech/atlas-core'
import {
  claimSpawn,
  type SpawnItem,
  type ToolCall,
  withInserted,
} from '@dltech/atlas-client/transcript'

import { ERowKind, type SpawnRow, type ThreadRow } from './row-types'

export type AnchoredRow = { row: ThreadRow; at: string | undefined }

export const spawnPoolOf = (spawns: readonly SpawnItem[] | undefined): Map<string, SpawnItem> =>
  new Map((spawns ?? []).map((spawn) => [spawn.agentId, spawn]))

export const teammatePoolOf = (spawns: readonly SpawnItem[] | undefined): Map<string, SpawnItem> =>
  new Map(
    (spawns ?? [])
      .filter((spawn) => isTeammateType(spawn.agentType))
      .map((spawn) => [spawn.agentId, spawn]),
  )

export function claimCallsOf(args: {
  calls: readonly ToolCall[]
  pool: Map<string, SpawnItem>
  claimed: SpawnItem[]
}): ToolCall[] {
  const calls: ToolCall[] = []
  for (const call of args.calls) {
    const spawn = claimSpawn({ call, pool: args.pool })
    if (spawn === undefined) calls.push(call)
    else args.claimed.push(spawn)
  }
  return calls
}

export const spawnRowOf = (spawn: SpawnItem): SpawnRow => ({ kind: ERowKind.Spawn, ...spawn })

export const agentOpenerOf = (args: {
  row: SpawnRow
  onOpenAgent?: ((agentId: string) => void) | undefined
}): (() => void) | undefined =>
  args.onOpenAgent === undefined || args.row.agentId.length === 0
    ? undefined
    : () => args.onOpenAgent?.(args.row.agentId)

export const withSpawnRows = (args: {
  rows: readonly AnchoredRow[]
  pool: Map<string, SpawnItem>
  claimed: readonly SpawnItem[]
}): ThreadRow[] =>
  withInserted({
    items: args.rows,
    inserted: [...args.claimed, ...args.pool.values()].map((spawn) => {
      const row = spawnRowOf(spawn)
      return { row, at: row.at }
    }),
  }).map((anchored) => anchored.row)
