import { isTeammateType, type RecordEvent } from '@dltech/atlas-core'
import { ESpawnRunKind, spawnDockOf, spawnRunsOf } from '@dltech/atlas-client/transcript'

import type { SpawnItem } from './transcript-agents'
import { ETurnKind, type Turn } from './transcript-turns'

export type SpawnFeed = {
  docked: readonly SpawnItem[]
  landedIds: ReadonlySet<string>
  spawns: readonly SpawnItem[]
}

export const EMPTY_SPAWN_FEED: SpawnFeed = { docked: [], landedIds: new Set(), spawns: [] }

export const spawnFeedOf = (args: {
  spawns: readonly SpawnItem[]
  events: readonly RecordEvent[]
}): SpawnFeed => {
  const dock = spawnDockOf({ items: args.spawns, events: args.events })
  const byId = new Map(args.spawns.map((spawn) => [spawn.agentId, spawn]))
  const docked = dock.docked.flatMap((item) => {
    const own = byId.get(item.agentId)
    return own === undefined ? [] : [own]
  })
  return {
    docked,
    landedIds: dock.landedIds,
    spawns: args.spawns.filter((spawn) => !isTeammateType(spawn.agentType)),
  }
}

export const DOCK_ROW_ID = 'spawn-dock'

export type FeedRow =
  | { kind: 'turn'; id: string; turn: Turn }
  | { kind: 'spawns'; id: string; spawns: SpawnItem[] }

type Mark = { kind: 'turn'; turn: Turn } | { kind: 'spawn'; spawn: SpawnItem }

const marksOf = (args: { turns: readonly Turn[]; feed: SpawnFeed }): Mark[] => {
  const byId = new Map(args.feed.spawns.map((spawn) => [spawn.agentId, spawn]))
  return args.turns.flatMap<Mark>((turn) => {
    if (turn.kind !== ETurnKind.Report || turn.item.ending !== true) return [{ kind: 'turn', turn }]
    const spawn = byId.get(turn.item.agentId)
    if (spawn === undefined) return [{ kind: 'turn', turn }]
    return args.feed.landedIds.has(turn.item.agentId) ? [{ kind: 'spawn', spawn }] : []
  })
}

const rowsOfMark = (mark: Mark): FeedRow[] => {
  if (mark.kind === 'turn') return [{ kind: 'turn', id: mark.turn.id, turn: mark.turn }]
  return [{ kind: 'spawns', id: mark.spawn.id, spawns: [mark.spawn] }]
}

const rowsOfRun = (run: ReturnType<typeof spawnRunsOf<Mark>>[number]): FeedRow[] => {
  if (run.kind === ESpawnRunKind.Row) return rowsOfMark(run.row)
  const spawns = run.rows.flatMap((mark) => (mark.kind === 'spawn' ? [mark.spawn] : []))
  const head = spawns[0]
  return head === undefined ? [] : [{ kind: 'spawns', id: head.id, spawns }]
}

export function feedRowsOf(args: { turns: readonly Turn[]; feed: SpawnFeed }): FeedRow[] {
  const marks = marksOf(args)
  const grouped = spawnRunsOf({ rows: marks, isSpawn: (mark) => mark.kind === 'spawn' }).flatMap(
    rowsOfRun,
  )
  if (args.feed.docked.length === 0) return grouped
  return [...grouped, { kind: 'spawns', id: DOCK_ROW_ID, spawns: [...args.feed.docked] }]
}
