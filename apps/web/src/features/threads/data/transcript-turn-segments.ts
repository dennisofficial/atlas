import { EWorkStep, workSummaryOf, type WorkStep } from '@dltech/atlas-client/transcript'

import { ETranscriptKind } from './transcript-kind'
import {
  ESegmentKind,
  type Segment,
  type TurnItem,
  type WorkItem,
  type WorkSegment,
} from './transcript-turn-types'

const TURN_START = 'start'

const stepsOf = (items: readonly WorkItem[]): WorkStep[] =>
  items.flatMap((item): WorkStep[] =>
    item.kind === ETranscriptKind.Thought
      ? [{ kind: EWorkStep.Thought, live: item.streaming || item.heldOpen }]
      : item.calls.map((call) => ({ kind: EWorkStep.Call, call: call.work })),
  )

export const latestOf = (stamps: ReadonlyArray<string | undefined>): string | undefined =>
  stamps.reduce<string | undefined>((latest, stamp) => {
    if (stamp === undefined) return latest
    if (latest === undefined) return stamp
    return Date.parse(stamp) < Date.parse(latest) ? latest : stamp
  }, undefined)

const finishedAtOf = (item: WorkItem): string | undefined =>
  item.kind === ETranscriptKind.Tools
    ? latestOf([item.at, ...item.calls.flatMap((call) => [call.at, call.settledAt])])
    : item.at

function workSegmentOf(args: {
  turnId: string
  after: string
  items: WorkItem[]
  startedAt: string | undefined
  answeredAt?: string | undefined
}): WorkSegment {
  const startedAt = args.startedAt ?? args.items[0]?.at
  const endedAt = latestOf([...args.items.map(finishedAtOf), args.answeredAt])
  return {
    kind: ESegmentKind.Work,
    id: `${args.turnId}:work:${args.after}`,
    items: args.items,
    summary: workSummaryOf(stepsOf(args.items)),
    running: false,
    ...(startedAt === undefined ? {} : { startedAt }),
    ...(endedAt === undefined ? {} : { endedAt }),
  }
}

export function segmentsOf(args: {
  turnId: string
  items: TurnItem[]
  startedAt: string | undefined
}): Segment[] {
  const segments: Segment[] = []
  let pending: WorkItem[] = []
  let after = TURN_START
  let startedAt = args.startedAt
  const flush = (answeredAt?: string) => {
    if (pending.length > 0)
      segments.push(
        workSegmentOf({
          turnId: args.turnId,
          after,
          items: pending,
          startedAt,
          answeredAt,
        }),
      )
    pending = []
  }
  args.items.forEach((item, index) => {
    if (item.kind === ETranscriptKind.Browser) {
      flush(item.at)
      const id = `${args.turnId}:browser:${item.id}`
      segments.push({
        kind: ESegmentKind.Browser,
        id,
        item,
        open: true,
        ...(item.at === undefined ? {} : { at: item.at }),
      })
      after = id
      startedAt = item.at
      return
    }
    if (item.kind !== ETranscriptKind.Agent) {
      pending.push(item)
      return
    }
    flush(item.at)
    const final = index === args.items.length - 1
    segments.push({ kind: ESegmentKind.Message, id: item.id, item, final })
    after = item.id
    startedAt = item.at
  })
  flush()
  return segments
}

function workStartAfter(args: {
  tail: Segment | undefined
  fallback: string | undefined
}): string | undefined {
  if (args.tail?.kind === ESegmentKind.Message) return args.tail.item.at
  if (args.tail?.kind === ESegmentKind.Browser) return args.tail.at
  return args.fallback
}

function runningWorkOf(args: {
  segment: WorkSegment
  turnStartedAt: string | undefined
}): WorkSegment {
  const startedAt = latestOf([args.segment.startedAt, args.turnStartedAt])
  return {
    ...args.segment,
    running: true,
    ...(startedAt === undefined ? {} : { startedAt }),
  }
}

export function withRunningTail(args: {
  turnId: string
  segments: Segment[]
  startedAt: string | undefined
  turnStartedAt: string | undefined
}): Segment[] {
  const { segments } = args
  const tail = segments.at(-1)
  if (tail?.kind === ESegmentKind.Message && tail.item.streaming) return segments
  if (tail?.kind === ESegmentKind.Browser) return segments
  if (tail?.kind === ESegmentKind.Work)
    return [
      ...segments.slice(0, -1),
      runningWorkOf({ segment: tail, turnStartedAt: args.turnStartedAt }),
    ]
  const after = tail?.id ?? TURN_START
  const startedAt = latestOf([
    workStartAfter({ tail, fallback: args.startedAt }),
    args.turnStartedAt,
  ])
  const placeholder = workSegmentOf({
    turnId: args.turnId,
    after,
    items: [],
    startedAt,
  })
  return [...segments, { ...placeholder, running: true }]
}

const settlesCard = (segment: Segment): boolean =>
  segment.kind === ESegmentKind.Message ||
  segment.kind === ESegmentKind.Browser ||
  (segment.kind === ESegmentKind.Work &&
    segment.items.some((item) => item.kind !== ETranscriptKind.Thought))

export function withBrowserFolding(args: { segments: Segment[]; running: boolean }): Segment[] {
  const trailing = args.running ? args.segments.findLastIndex(settlesCard) : -1
  return args.segments.map((segment, index) => {
    if (segment.kind !== ESegmentKind.Browser) return segment
    const open = index === trailing
    return segment.open === open ? segment : { ...segment, open }
  })
}
