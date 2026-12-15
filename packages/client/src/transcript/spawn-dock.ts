import { isNoticeDelivery, isTeammateType, type RecordEvent } from '@dltech/atlas-core'

import { fleetReleasesOf } from './fleet-release'
import type { SpawnItem } from './spawns'

export const SPAWN_TILE_CAP = 5
export const SPAWN_LIST_CAP = 5

export type SpawnDock = { docked: SpawnItem[]; landedIds: ReadonlySet<string> }

type TurnStart = { turnId: string; seq: number; index: number }

type Landings = { byAgent: Map<string, number | undefined> }

function turnStartsOf(events: readonly RecordEvent[]): TurnStart[] {
  const starts: TurnStart[] = []
  for (const event of events) {
    if (event.type !== 'turn-started') continue
    starts.push({ turnId: event.turnId, seq: event.seq, index: starts.length })
  }
  return starts
}

function nextStartAfter(args: { starts: readonly TurnStart[]; seq: number }): number | undefined {
  return args.starts.find((start) => start.seq > args.seq)?.index
}

function landingsOf(events: readonly RecordEvent[]): Landings {
  const starts = turnStartsOf(events)
  const bySeq = new Map(starts.map((start) => [start.seq, start]))
  const releases = fleetReleasesOf(events)
  const releasedAt = new Map<number, string[]>()
  for (const [agentId, release] of releases) {
    releasedAt.set(release.seq, [...(releasedAt.get(release.seq) ?? []), agentId])
  }
  const recorded = new Map<string, number | undefined>()
  const delivered = new Map<string, number | undefined>()
  const open: TurnStart[] = []
  for (const event of events) {
    if (event.type === 'turn-started') {
      const repeated = open.findLastIndex((turn) => turn.turnId === event.turnId)
      if (repeated >= 0) open.splice(repeated, 1)
      const start = bySeq.get(event.seq)
      if (start !== undefined) open.push(start)
      continue
    }
    if (event.type === 'turn-ended') {
      const ended = open.findLastIndex((turn) => turn.turnId === event.turnId)
      if (ended >= 0) open.splice(ended, 1)
      continue
    }
    if (event.type === 'agent-restarted') {
      recorded.delete(event.agentId)
      delivered.delete(event.agentId)
      continue
    }
    if (event.type !== 'agent-ended') continue
    const turn = open.at(-1)
    const landing = turn === undefined ? nextStartAfter({ starts, seq: event.seq }) : turn.index
    if (event.held !== true) {
      if (isNoticeDelivery(event)) delivered.set(event.agentId, landing)
      else recorded.set(event.agentId, landing)
    }
    for (const agentId of releasedAt.get(event.seq) ?? []) recorded.set(agentId, landing)
  }
  return { byAgent: new Map([...recorded, ...delivered]) }
}

const timeOf = (at: string | undefined): number | undefined => {
  if (at === undefined) return undefined
  const time = Date.parse(at)
  return Number.isNaN(time) ? undefined : time
}

const startTimeOf = (item: SpawnItem): number => timeOf(item.at) ?? Number.NEGATIVE_INFINITY

const endedTimeOf = (item: SpawnItem): number => timeOf(item.endedAt) ?? Number.NEGATIVE_INFINITY

const mergedOf = (args: {
  events: readonly RecordEvent[]
  lifecycle: readonly RecordEvent[]
}): RecordEvent[] => {
  const bySeq = new Map<number, RecordEvent>()
  for (const event of args.lifecycle) bySeq.set(event.seq, event)
  for (const event of args.events) bySeq.set(event.seq, event)
  return [...bySeq.values()].sort((left, right) => left.seq - right.seq)
}

export function spawnDockOf(args: {
  items: readonly SpawnItem[]
  events: readonly RecordEvent[]
  lifecycle?: readonly RecordEvent[] | undefined
}): SpawnDock {
  const landings = landingsOf(
    mergedOf({ events: args.events, lifecycle: args.lifecycle ?? [] }).filter(
      (event) => event.depth === 0,
    ),
  )
  const docked: SpawnItem[] = []
  const landedIds = new Set<string>()
  for (const item of args.items) {
    if (isTeammateType(item.agentType)) continue
    if (item.endedAt === undefined) {
      docked.push(item)
      continue
    }
    const landing = landings.byAgent.get(item.agentId)
    if (landing === undefined) {
      docked.push(item)
      continue
    }
    landedIds.add(item.agentId)
  }
  const running = docked
    .filter((item) => item.endedAt === undefined)
    .sort((left, right) => startTimeOf(left) - startTimeOf(right))
  const ended = docked
    .filter((item) => item.endedAt !== undefined)
    .sort((left, right) => endedTimeOf(right) - endedTimeOf(left))
  return { docked: [...running, ...ended], landedIds }
}

export function spawnCapOf<T>(args: {
  members: readonly T[]
  isRunning: (member: T) => boolean
  shown: number
}): { visible: T[]; hidden: number } {
  const running = args.members.filter((member) => args.isRunning(member))
  const settled = args.members.filter((member) => !args.isRunning(member))
  const visible = [...running, ...settled.slice(0, Math.max(0, args.shown))]
  return { visible, hidden: args.members.length - visible.length }
}
