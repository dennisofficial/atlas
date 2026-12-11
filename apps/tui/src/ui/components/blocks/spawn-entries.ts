import {
  claimSpawn,
  EEntryKind,
  type SpawnItem,
  type TranscriptEntry,
} from '@dltech/atlas-client/transcript'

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

const spawnKeysOf = (item: SpawnItem): string => `spawn:${item.agentId}`

function tokensOfTools(args: {
  entry: Extract<TranscriptEntry, { kind: EEntryKind.ToolsRan }>
  pool: Map<string, SpawnItem>
}): Token[] {
  const tokens: Token[] = []
  let segment: number[] = []
  let segmentIndex = 0

  const flush = (): void => {
    if (segment.length === 0) return
    const calls = segment.map((at) => args.entry.run.calls[at]).filter((call) => call !== undefined)
    segment = []
    if (calls.length === 0) return
    const key = segmentIndex === 0 ? args.entry.key : `${args.entry.key}:${segmentIndex}`
    tokens.push({
      kind: 'entry',
      key,
      entry: { ...args.entry, key, run: { ...args.entry.run, calls } },
    })
    segmentIndex += 1
  }

  args.entry.run.calls.forEach((call, at) => {
    const spawn = claimSpawn({ call, pool: args.pool })
    if (spawn === undefined) {
      segment.push(at)
      return
    }
    flush()
    tokens.push({ kind: 'spawn', item: spawn })
  })
  flush()
  return tokens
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

export function spawnDisplayEntriesOf(args: {
  entries: readonly TranscriptEntry[]
  spawns: readonly SpawnItem[]
}): SpawnDisplayEntry[] {
  const pool = new Map(args.spawns.map((spawn) => [spawn.agentId, spawn]))
  const tokens: Token[] = []

  for (const entry of args.entries) {
    if (entry.kind === EEntryKind.ToolsRan) {
      tokens.push(...tokensOfTools({ entry, pool }))
      continue
    }
    tokens.push({ kind: 'entry', key: entry.key, entry })
  }

  for (const leftover of pool.values()) tokens.push({ kind: 'spawn', item: leftover })

  return groupedOf(tokens)
}
