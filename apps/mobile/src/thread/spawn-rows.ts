import { isTeammateType } from '@dltech/atlas-core'
import {
  claimSpawn,
  EEntryKind,
  spawnLanded,
  type SpawnItem,
  type ToolCall,
  type TranscriptEntry,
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

export const lastEndingKeyOf = (entries: readonly TranscriptEntry[]): Map<string, string> => {
  const last = new Map<string, string>()
  for (const entry of entries) {
    if (entry.kind === EEntryKind.AgentEnded) last.set(entry.agentId, entry.key)
  }
  return last
}

export const currentEndingSpawnOf = (args: {
  entry: TranscriptEntry
  pool: Map<string, SpawnItem>
  lastEndingKeys: ReadonlyMap<string, string>
}): SpawnItem | null => {
  if (args.entry.kind !== EEntryKind.AgentEnded) return null
  if (args.lastEndingKeys.get(args.entry.agentId) !== args.entry.key) return null
  const spawn = args.pool.get(args.entry.agentId)
  if (spawn === undefined || !spawnLanded(spawn)) return null
  if (isTeammateType(spawn.agentType)) return null
  return spawn
}

const anchoredOf = (spawn: SpawnItem): AnchoredRow => {
  const row = spawnRowOf(spawn)
  return { row, at: row.at }
}

export const landedRestOf = (args: {
  landedIds: ReadonlySet<string> | undefined
  pool: Map<string, SpawnItem>
  rendered: ReadonlySet<string>
}): AnchoredRow[] => {
  if (args.landedIds === undefined) return []
  const rest: AnchoredRow[] = []
  for (const agentId of args.landedIds) {
    if (args.rendered.has(agentId)) continue
    const spawn = args.pool.get(agentId)
    if (spawn === undefined) continue
    rest.push({ row: spawnRowOf(spawn), at: spawn.endedAt ?? spawn.at })
  }
  return rest
}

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
  extra?: readonly AnchoredRow[] | undefined
}): ThreadRow[] =>
  withInserted({
    items: args.rows,
    inserted: [...[...args.claimed, ...args.pool.values()].map(anchoredOf), ...(args.extra ?? [])],
  }).map((anchored) => anchored.row)
