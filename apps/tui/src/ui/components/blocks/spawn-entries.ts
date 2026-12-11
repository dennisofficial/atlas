import { EEntryKind, type SpawnItem, type TranscriptEntry } from '@dltech/atlas-client/transcript'

export enum ESpawnDisplayKind {
  Entry = 'entry',
  Spawn = 'spawn',
  Group = 'spawn-group',
}

export type SpawnDisplayEntry =
  | { kind: ESpawnDisplayKind.Entry; key: string; entry: TranscriptEntry }
  | { kind: ESpawnDisplayKind.Spawn; key: string; item: SpawnItem }
  | { kind: ESpawnDisplayKind.Group; key: string; items: SpawnItem[] }

type SpawnToken = { kind: 'spawn'; item: SpawnItem }

type EntryToken = { kind: 'entry'; key: string; entry: TranscriptEntry }

type Token = SpawnToken | EntryToken

export const DOCK_KEY = 'spawn-dock'

const spawnKeysOf = (item: SpawnItem): string => `spawn:${item.agentId}`

const endedAgentIdOf = (entry: TranscriptEntry): string | undefined => {
  if (entry.kind === EEntryKind.AgentEnded) return entry.agentId
  if (entry.kind === EEntryKind.AgentReported) return entry.agentId
  return undefined
}

function groupedOf(tokens: readonly Token[]): SpawnDisplayEntry[] {
  const entries: SpawnDisplayEntry[] = []
  let index = 0
  while (index < tokens.length) {
    const token = tokens[index]
    if (token === undefined) break
    if (token.kind === 'entry') {
      entries.push({ kind: ESpawnDisplayKind.Entry, key: token.key, entry: token.entry })
      index += 1
      continue
    }
    const items: SpawnItem[] = []
    while (index < tokens.length) {
      const candidate = tokens[index]
      if (candidate === undefined || candidate.kind !== 'spawn') break
      items.push(candidate.item)
      index += 1
    }
    const first = items[0]
    if (first === undefined) continue
    if (items.length === 1) {
      entries.push({ kind: ESpawnDisplayKind.Spawn, key: spawnKeysOf(first), item: first })
    } else {
      entries.push({
        kind: ESpawnDisplayKind.Group,
        key: `spawn-group:${first.agentId}`,
        items,
      })
    }
  }
  return entries
}

function dockDisplayOf(docked: readonly SpawnItem[]): SpawnDisplayEntry | undefined {
  const first = docked[0]
  if (first === undefined) return undefined
  if (docked.length === 1) return { kind: ESpawnDisplayKind.Spawn, key: DOCK_KEY, item: first }
  return { kind: ESpawnDisplayKind.Group, key: DOCK_KEY, items: [...docked] }
}

export function spawnDisplayEntriesOf(args: {
  entries: readonly TranscriptEntry[]
  spawns: readonly SpawnItem[]
  docked?: readonly SpawnItem[]
  landedIds?: ReadonlySet<string>
}): SpawnDisplayEntry[] {
  const pool = new Map(args.spawns.map((spawn) => [spawn.agentId, spawn]))
  const landedIds = args.landedIds ?? new Set<string>()
  const placed = new Set<string>()
  const tokens: Token[] = []

  for (const entry of args.entries) {
    const agentId = endedAgentIdOf(entry)
    if (agentId !== undefined && landedIds.has(agentId)) {
      if (placed.has(agentId)) continue
      const item = pool.get(agentId)
      if (item !== undefined) {
        placed.add(agentId)
        tokens.push({ kind: 'spawn', item })
        continue
      }
    }
    tokens.push({ kind: 'entry', key: entry.key, entry })
  }

  const displays = groupedOf(tokens)
  const dock = dockDisplayOf(args.docked ?? [])
  if (dock !== undefined) displays.push(dock)
  return displays
}
