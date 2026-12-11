import { isTeammateType, type RecordEvent } from '@dltech/atlas-core'

import type { SpawnItem } from './spawns'

export const SPAWN_TILE_CAP = 5
export const SPAWN_LIST_CAP = 5

export type SpawnDock = { docked: SpawnItem[]; landedIds: ReadonlySet<string> }

type TurnSpan = { turnId: string; startedAt: string; endedAt: string | undefined }

function turnSpansOf(events: readonly RecordEvent[]): TurnSpan[] {
  const spans: TurnSpan[] = []
  const open: TurnSpan[] = []
  for (const event of events) {
    if (event.type === 'turn-started') {
      const previous = open.findLastIndex((span) => span.turnId === event.turnId)
      const earlier = previous < 0 ? undefined : open[previous]
      if (earlier !== undefined) {
        earlier.endedAt = event.at
        open.splice(previous, 1)
      }
      const span: TurnSpan = { turnId: event.turnId, startedAt: event.at, endedAt: undefined }
      spans.push(span)
      open.push(span)
      continue
    }
    if (event.type === 'turn-ended') {
      const index = open.findLastIndex((span) => span.turnId === event.turnId)
      const span = index < 0 ? undefined : open[index]
      if (span !== undefined) {
        span.endedAt = event.at
        open.splice(index, 1)
      }
    }
  }
  return spans
}

const timeOf = (at: string | undefined): number | undefined => {
  if (at === undefined) return undefined
  const time = Date.parse(at)
  return Number.isNaN(time) ? undefined : time
}

function landingOf(args: { spans: readonly TurnSpan[]; endedAt: number }): number | undefined {
  let landing: number | undefined
  for (let index = 0; index < args.spans.length; index += 1) {
    const span = args.spans[index]
    if (span === undefined) continue
    const start = timeOf(span.startedAt)
    const end = timeOf(span.endedAt)
    const open =
      start !== undefined && start <= args.endedAt && (end === undefined || end >= args.endedAt)
    if (open) landing = index
  }
  if (landing !== undefined) return landing
  for (let index = 0; index < args.spans.length; index += 1) {
    const span = args.spans[index]
    const start = span === undefined ? undefined : timeOf(span.startedAt)
    if (start !== undefined && start > args.endedAt) return index
  }
  return undefined
}

const startTimeOf = (item: SpawnItem): number => timeOf(item.at) ?? Number.NEGATIVE_INFINITY

const endedTimeOf = (item: SpawnItem): number => timeOf(item.endedAt) ?? Number.NEGATIVE_INFINITY

export function spawnDockOf(args: {
  items: readonly SpawnItem[]
  events: readonly RecordEvent[]
}): SpawnDock {
  const spans = turnSpansOf(args.events)
  const latest = spans.length - 1
  const docked: SpawnItem[] = []
  const landedIds = new Set<string>()
  for (const item of args.items) {
    if (isTeammateType(item.agentType)) continue
    const endedAt = timeOf(item.endedAt)
    if (endedAt === undefined) {
      docked.push(item)
      continue
    }
    const landing = landingOf({ spans, endedAt })
    if (landing === undefined || landing === latest) {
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
