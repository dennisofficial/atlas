import { isTeammateType, type RecordEvent } from '@dltech/atlas-core'
import { ESpawnRunKind, spawnDockOf, spawnRunsOf } from '@dltech/atlas-client/transcript'

import type { SpawnItem } from './transcript-agents'
import { ESegmentKind, ETurnKind, type Segment, type Turn } from './transcript-turns'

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

export enum EFeedRow {
  Turn = 'turn',
  Spawns = 'spawns',
}

export type FeedRow =
  | { kind: EFeedRow.Turn; id: string; turn: Turn }
  | { kind: EFeedRow.Spawns; id: string; spawns: SpawnItem[] }

enum EMark {
  Turn = 'turn',
  Spawn = 'spawn',
}

type Mark =
  | { kind: EMark.Turn; turn: Turn; at: string | undefined }
  | { kind: EMark.Spawn; spawn: SpawnItem; at: string | undefined }

const timeOf = (at: string | undefined): number => {
  const time = at === undefined ? Number.NaN : Date.parse(at)
  return Number.isNaN(time) ? Number.POSITIVE_INFINITY : time
}

const segmentAtOf = (segment: Segment): string | undefined =>
  segment.kind === ESegmentKind.Message
    ? segment.item.at
    : segment.kind === ESegmentKind.Work
      ? segment.startedAt
      : segment.at

const earliestOf = (stamps: ReadonlyArray<string | undefined>): string | undefined =>
  stamps.reduce<string | undefined>((earliest, stamp) => {
    if (stamp === undefined) return earliest
    if (earliest === undefined) return stamp
    return Date.parse(stamp) < Date.parse(earliest) ? stamp : earliest
  }, undefined)

const turnStartAt = (turn: Turn): string | undefined =>
  turn.kind === ETurnKind.Agent
    ? earliestOf([...turn.segments.map(segmentAtOf), ...turn.spawns.map((spawn) => spawn.at)])
    : turn.item.at

const spawnAtOf = (spawn: SpawnItem): string | undefined => spawn.endedAt ?? spawn.at

const insertUnreported = (args: {
  marks: Mark[]
  feed: SpawnFeed
  consumed: ReadonlySet<string>
}): Mark[] => {
  const missing = args.feed.spawns
    .filter((spawn) => args.feed.landedIds.has(spawn.agentId) && !args.consumed.has(spawn.agentId))
    .sort((left, right) => timeOf(spawnAtOf(left)) - timeOf(spawnAtOf(right)))
  const marks = [...args.marks]
  for (const spawn of missing) {
    const at = spawnAtOf(spawn)
    const landAt = timeOf(at)
    const index = marks.findIndex((mark) => timeOf(mark.at) > landAt)
    const mark: Mark = { kind: EMark.Spawn, spawn, at }
    marks.splice(index === -1 ? marks.length : index, 0, mark)
  }
  return marks
}

const marksOf = (args: { turns: readonly Turn[]; feed: SpawnFeed }): Mark[] => {
  const byId = new Map(args.feed.spawns.map((spawn) => [spawn.agentId, spawn]))
  const consumed = new Set<string>()
  const marks: Mark[] = []
  for (const turn of args.turns) {
    if (turn.kind !== ETurnKind.Report || turn.item.ending !== true) {
      marks.push({ kind: EMark.Turn, turn, at: turnStartAt(turn) })
      continue
    }
    const spawn = byId.get(turn.item.agentId)
    if (spawn === undefined) {
      marks.push({ kind: EMark.Turn, turn, at: turnStartAt(turn) })
      continue
    }
    if (!args.feed.landedIds.has(turn.item.agentId)) continue
    consumed.add(turn.item.agentId)
    marks.push({ kind: EMark.Spawn, spawn, at: spawnAtOf(spawn) })
  }
  return insertUnreported({ marks, feed: args.feed, consumed })
}

const rowsOfMark = (mark: Mark): FeedRow[] => {
  if (mark.kind === EMark.Turn) return [{ kind: EFeedRow.Turn, id: mark.turn.id, turn: mark.turn }]
  return [{ kind: EFeedRow.Spawns, id: mark.spawn.id, spawns: [mark.spawn] }]
}

const rowsOfRun = (run: ReturnType<typeof spawnRunsOf<Mark>>[number]): FeedRow[] => {
  if (run.kind === ESpawnRunKind.Row) return rowsOfMark(run.row)
  const spawns = run.rows.flatMap((mark) => (mark.kind === EMark.Spawn ? [mark.spawn] : []))
  const head = spawns[0]
  return head === undefined ? [] : [{ kind: EFeedRow.Spawns, id: head.id, spawns }]
}

export function feedRowsOf(args: { turns: readonly Turn[]; feed: SpawnFeed }): FeedRow[] {
  const marks = marksOf(args)
  const grouped = spawnRunsOf({
    rows: marks,
    isSpawn: (mark) => mark.kind === EMark.Spawn,
  }).flatMap(rowsOfRun)
  if (args.feed.docked.length === 0) return grouped
  return [...grouped, { kind: EFeedRow.Spawns, id: DOCK_ROW_ID, spawns: [...args.feed.docked] }]
}
