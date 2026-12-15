import { isTeammateType, type RecordEvent } from '@dltech/atlas-core'
import {
  ECardMemberKind,
  NO_SHELL_CARDS,
  shellCardsOf,
  spawnDockOf,
  type CardMember,
  type ShellCards,
  type ShellCardItem,
} from '@dltech/atlas-client/transcript'

import type { SpawnItem } from './transcript-agents'
import { ESegmentKind, ETurnKind, type Segment, type Turn } from './transcript-turns'

export type WebCardMember = CardMember<SpawnItem>

export type SpawnFeed = {
  docked: readonly SpawnItem[]
  landedIds: ReadonlySet<string>
  spawns: readonly SpawnItem[]
  shells?: ShellCards
}

export const EMPTY_SPAWN_FEED: SpawnFeed = {
  docked: [],
  landedIds: new Set(),
  spawns: [],
  shells: NO_SHELL_CARDS,
}

const mergedOf = (args: {
  events: readonly RecordEvent[]
  lifecycle: readonly RecordEvent[]
}): RecordEvent[] => {
  const bySeq = new Map<number, RecordEvent>()
  for (const event of args.lifecycle) bySeq.set(event.seq, event)
  for (const event of args.events) bySeq.set(event.seq, event)
  return [...bySeq.values()].sort((left, right) => left.seq - right.seq)
}

export const spawnFeedOf = (args: {
  spawns: readonly SpawnItem[]
  events: readonly RecordEvent[]
  lifecycle?: readonly RecordEvent[] | undefined
}): SpawnFeed => {
  const merged = mergedOf({ events: args.events, lifecycle: args.lifecycle ?? [] })
  const dock = spawnDockOf({ items: args.spawns, events: merged })
  const byId = new Map(args.spawns.map((spawn) => [spawn.agentId, spawn]))
  const docked = dock.docked.flatMap((item) => {
    const own = byId.get(item.agentId)
    return own === undefined ? [] : [own]
  })
  return {
    docked,
    landedIds: dock.landedIds,
    spawns: args.spawns.filter((spawn) => !isTeammateType(spawn.agentType)),
    shells: shellCardsOf({ events: merged.filter((event) => event.depth === 0) }),
  }
}

export const DOCK_ROW_ID = 'spawn-dock'

export enum EFeedRow {
  Turn = 'turn',
  Spawns = 'spawns',
}

export type FeedRow =
  | { kind: EFeedRow.Turn; id: string; turn: Turn }
  | { kind: EFeedRow.Spawns; id: string; members: WebCardMember[] }

enum EMark {
  Turn = 'turn',
  Spawn = 'spawn',
  Shell = 'shell',
}

type Mark =
  | { kind: EMark.Turn; turn: Turn; at: string | undefined }
  | { kind: EMark.Spawn; spawn: SpawnItem; at: string | undefined }
  | { kind: EMark.Shell; shell: ShellCardItem; at: string | undefined }

const timeOf = (at: string | undefined): number => {
  if (at === undefined) return Number.NaN
  const time = Date.parse(at)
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

const instantOf = (at: string | undefined): number | undefined => {
  if (at === undefined) return undefined
  const time = Date.parse(at)
  return Number.isNaN(time) ? undefined : time
}

const reportAtOf = (turn: Turn | undefined): string | undefined =>
  turn?.kind === ETurnKind.Report ? turn.item.at : undefined

const landedEndingsOf = (args: {
  turns: readonly Turn[]
  feed: SpawnFeed
  byId: ReadonlyMap<string, SpawnItem>
}): { absorb: Map<number, SpawnItem>; drop: Set<number> } => {
  const indexesByAgent = new Map<string, number[]>()
  args.turns.forEach((turn, index) => {
    if (turn.kind !== ETurnKind.Report || turn.item.ending !== true) return
    const agentId = turn.item.agentId
    if (!args.feed.landedIds.has(agentId) || !args.byId.has(agentId)) return
    indexesByAgent.set(agentId, [...(indexesByAgent.get(agentId) ?? []), index])
  })
  const absorb = new Map<number, SpawnItem>()
  const drop = new Set<number>()
  for (const [agentId, indexes] of indexesByAgent) {
    const spawn = args.byId.get(agentId)
    const first = indexes[0]
    if (spawn === undefined || first === undefined) continue
    const endedAt = instantOf(spawn.endedAt)
    const exact = indexes.find((index) => {
      const at = instantOf(reportAtOf(args.turns[index]))
      return at !== undefined && at === endedAt
    })
    const anchor = exact ?? indexes[indexes.length - 1] ?? first
    absorb.set(anchor, spawn)
    for (const index of indexes) {
      if (index === anchor) continue
      const at = instantOf(reportAtOf(args.turns[index]))
      if (at !== undefined && endedAt !== undefined && at >= endedAt) drop.add(index)
    }
  }
  return { absorb, drop }
}

const marksOf = (args: { turns: readonly Turn[]; feed: SpawnFeed }): Mark[] => {
  const byId = new Map(args.feed.spawns.map((spawn) => [spawn.agentId, spawn]))
  const consumed = new Set<string>()
  const { absorb, drop } = landedEndingsOf({ turns: args.turns, feed: args.feed, byId })
  const marks: Mark[] = []
  args.turns.forEach((turn, index) => {
    const spawn = absorb.get(index)
    if (spawn !== undefined) {
      consumed.add(spawn.agentId)
      marks.push({ kind: EMark.Spawn, spawn, at: spawnAtOf(spawn) })
      return
    }
    if (drop.has(index)) return
    if (turn.kind === ETurnKind.Notice) {
      const shell = (args.feed.shells ?? NO_SHELL_CARDS).landed.get(turn.item.id)
      if (shell !== undefined) {
        marks.push({ kind: EMark.Shell, shell, at: turn.item.at })
        return
      }
    }
    if (turn.kind !== ETurnKind.Report || turn.item.ending !== true) {
      marks.push({ kind: EMark.Turn, turn, at: turnStartAt(turn) })
      return
    }
    if (!args.feed.landedIds.has(turn.item.agentId) && byId.has(turn.item.agentId)) return
    marks.push({ kind: EMark.Turn, turn, at: turnStartAt(turn) })
  })
  return insertUnreported({ marks, feed: args.feed, consumed })
}

const membersOfMark = (mark: Mark): WebCardMember[] =>
  mark.kind === EMark.Spawn
    ? [{ kind: ECardMemberKind.Agent, item: mark.spawn }]
    : mark.kind === EMark.Shell
      ? [{ kind: ECardMemberKind.Shell, item: mark.shell }]
      : []

const isCardMark = (mark: Mark): boolean => mark.kind !== EMark.Turn

const groupOfMark = (mark: Mark): string | undefined => {
  if (mark.kind === EMark.Spawn) return mark.spawn.group
  return mark.kind === EMark.Shell ? mark.shell.id : undefined
}

export function feedRowsOf(args: { turns: readonly Turn[]; feed: SpawnFeed }): FeedRow[] {
  const marks = marksOf(args)
  const grouped = rowsOfRuns(marks)
  const shells = args.feed.shells ?? NO_SHELL_CARDS
  const dock: WebCardMember[] = [
    ...args.feed.docked.map((item) => ({ kind: ECardMemberKind.Agent, item }) as const),
    ...shells.docked.map((item) => ({ kind: ECardMemberKind.Shell, item }) as const),
  ]
  if (dock.length === 0) return grouped
  return [...grouped, { kind: EFeedRow.Spawns, id: DOCK_ROW_ID, members: dock }]
}

function rowsOfRuns(marks: readonly Mark[]): FeedRow[] {
  const rows: FeedRow[] = []
  let index = 0
  while (index < marks.length) {
    const mark = marks[index]
    if (mark === undefined) break
    if (mark.kind === EMark.Turn) {
      rows.push({ kind: EFeedRow.Turn, id: mark.turn.id, turn: mark.turn })
      index += 1
      continue
    }
    const members = membersOfMark(mark)
    let next = index + 1
    const key = groupOfMark(mark)
    while (key !== undefined && next < marks.length) {
      const candidate = marks[next]
      if (candidate === undefined || !isCardMark(candidate)) break
      if (groupOfMark(candidate) !== key) break
      members.push(...membersOfMark(candidate))
      next += 1
    }
    if (members.length > 0)
      rows.push({ kind: EFeedRow.Spawns, id: memberRowIdOf(members), members })
    index = next
  }
  return rows
}

const memberRowIdOf = (members: readonly WebCardMember[]): string => {
  const first = members[0]
  if (first === undefined) return DOCK_ROW_ID
  return first.item.id
}
