import {
  EWorkStep,
  type WorkSegmentSummary,
  workSummaryOf,
  type WorkStep,
} from '@dltech/atlas-client/transcript'

import {
  ETranscriptKind,
  type ReportItem,
  type SpawnItem,
  type TranscriptRow,
} from './transcript-items'
import type { ToolPictureItem } from './transcript-tools'

type ItemOf<TKind extends ETranscriptKind> = Extract<TranscriptRow, { kind: TKind }>
type AgentItem = ItemOf<ETranscriptKind.Agent>
export type WorkItem = ItemOf<ETranscriptKind.Thought> | ItemOf<ETranscriptKind.Tools>

export enum ETurnKind {
  User = 'user',
  Agent = 'agent',
  AgentSaid = 'agent-said',
  Report = 'report',
  Notice = 'notice',
  SignIn = 'sign-in',
  Request = 'request',
  Rotation = 'rotation',
}

export enum ESegmentKind {
  Work = 'work',
  Message = 'message',
  Images = 'images',
  Browser = 'browser',
}

export type WorkSegment = {
  kind: ESegmentKind.Work
  id: string
  items: WorkItem[]
  summary: WorkSegmentSummary
  running: boolean
  startedAt?: string
  endedAt?: string
}

export type MessageSegment = {
  kind: ESegmentKind.Message
  id: string
  item: AgentItem
  final: boolean
}

export type ImagesSegment = {
  kind: ESegmentKind.Images
  id: string
  images: ToolPictureItem[]
  at?: string
}

export type BrowserSegment = {
  kind: ESegmentKind.Browser
  id: string
  item: ItemOf<ETranscriptKind.Browser>
  open: boolean
  at?: string
}

export type Segment = WorkSegment | MessageSegment | ImagesSegment | BrowserSegment

export type UserTurn = {
  kind: ETurnKind.User
  id: string
  item: ItemOf<ETranscriptKind.User>
}

export type AgentSaidTurn = {
  kind: ETurnKind.AgentSaid
  id: string
  item: AgentItem
}

export type ReportTurn = {
  kind: ETurnKind.Report
  id: string
  item: ReportItem
}

export type AgentTurn = {
  kind: ETurnKind.Agent
  id: string
  segments: Segment[]
  spawns: SpawnItem[]
  running: boolean
  fast?: true
}

export type NoticeTurn = {
  kind: ETurnKind.Notice
  id: string
  item: ItemOf<ETranscriptKind.Notice>
}

export type SignInTurn = {
  kind: ETurnKind.SignIn
  id: string
  item: ItemOf<ETranscriptKind.SignIn>
}

export type RequestTurn = {
  kind: ETurnKind.Request
  id: string
  item: ItemOf<ETranscriptKind.Request>
}

export type RotationTurn = {
  kind: ETurnKind.Rotation
  id: string
  item: ItemOf<ETranscriptKind.Rotation>
}

export type Turn =
  | UserTurn
  | AgentSaidTurn
  | ReportTurn
  | NoticeTurn
  | SignInTurn
  | RequestTurn
  | RotationTurn
  | AgentTurn

export const WORKING_TURN_ID = 'working'
const TURN_START = 'start'

const stepsOf = (items: readonly WorkItem[]): WorkStep[] =>
  items.flatMap((item): WorkStep[] =>
    item.kind === ETranscriptKind.Thought
      ? [{ kind: EWorkStep.Thought, live: item.streaming || item.heldOpen }]
      : item.calls.map((call) => ({ kind: EWorkStep.Call, call: call.work })),
  )

type TurnStart = { id: string; at?: string | undefined }

type Run = Exclude<
  TranscriptRow,
  | ItemOf<ETranscriptKind.User>
  | ItemOf<ETranscriptKind.Notice>
  | ItemOf<ETranscriptKind.SignIn>
  | ItemOf<ETranscriptKind.Request>
  | ItemOf<ETranscriptKind.Rotation>
  | ReportItem
>

const latestOf = (stamps: ReadonlyArray<string | undefined>): string | undefined =>
  stamps.reduce<string | undefined>((latest, stamp) => {
    if (stamp === undefined) return latest
    if (latest === undefined) return stamp
    return Date.parse(stamp) < Date.parse(latest) ? latest : stamp
  }, undefined)

const finishedAtOf = (item: WorkItem): string | undefined =>
  item.kind === ETranscriptKind.Tools
    ? latestOf([item.at, ...item.calls.flatMap((call) => [call.at, call.settledAt])])
    : item.at

const imagesReadIn = (item: WorkItem): ToolPictureItem[] =>
  item.kind === ETranscriptKind.Tools
    ? item.calls.flatMap((call) => (call.image === undefined ? [] : [call.image]))
    : []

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

type TurnItem = WorkItem | AgentItem | ItemOf<ETranscriptKind.Browser>

function segmentsOf(args: {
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
      const images = imagesReadIn(item)
      if (images.length === 0) return
      const at = finishedAtOf(item)
      flush(at)
      const id = `${args.turnId}:images:${item.id}`
      segments.push({
        kind: ESegmentKind.Images,
        id,
        images,
        ...(at === undefined ? {} : { at }),
      })
      after = id
      startedAt = at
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
  if (args.tail?.kind === ESegmentKind.Images) return args.tail.at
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

function withRunningTail(args: {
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

const isAgentSaid = (item: TranscriptRow): item is AgentItem =>
  item.kind === ETranscriptKind.Agent && item.sender !== undefined

const settlesCard = (segment: Segment): boolean =>
  segment.kind === ESegmentKind.Message ||
  segment.kind === ESegmentKind.Browser ||
  segment.kind === ESegmentKind.Images ||
  (segment.kind === ESegmentKind.Work &&
    segment.items.some((item) => item.kind !== ETranscriptKind.Thought))

function withBrowserFolding(args: { segments: Segment[]; running: boolean }): Segment[] {
  const trailing = args.running ? args.segments.findLastIndex(settlesCard) : -1
  return args.segments.map((segment, index) => {
    if (segment.kind !== ESegmentKind.Browser) return segment
    const open = index === trailing
    return segment.open === open ? segment : { ...segment, open }
  })
}

const isFastItem = (item: TranscriptRow): boolean =>
  item.kind === ETranscriptKind.Agent && item.fast === true

function agentTurnOf(args: {
  run: Run[]
  after: TurnStart | null
  running: boolean
  turnStartedAt?: string | undefined
}): AgentTurn {
  const { run } = args
  const spawns = run.filter((item): item is SpawnItem => item.kind === ETranscriptKind.Spawn)
  const rest = run.filter((item): item is TurnItem => item.kind !== ETranscriptKind.Spawn)
  const id = `turn:${args.after?.id ?? run[0]?.id ?? WORKING_TURN_ID}`
  const startedAt = args.after?.at ?? run[0]?.at
  const segments = withBrowserFolding({
    segments: segmentsOf({ turnId: id, items: rest, startedAt }),
    running: args.running,
  })
  return {
    kind: ETurnKind.Agent,
    id,
    segments: args.running
      ? withRunningTail({ turnId: id, segments, startedAt, turnStartedAt: args.turnStartedAt })
      : segments,
    spawns,
    running: args.running,
    ...(rest.some(isFastItem) ? { fast: true as const } : {}),
  }
}

export function turnsOf(args: {
  items: readonly TranscriptRow[]
  working: boolean
  waking?: boolean
  turnStartedAt?: string | undefined
}): Turn[] {
  const turns: Turn[] = []
  let run: Run[] = []
  let after: TurnStart | null = null

  const closeRun = (running: boolean) => {
    if (run.length > 0 || running)
      turns.push(agentTurnOf({ run, after, running, turnStartedAt: args.turnStartedAt }))
    run = []
  }

  for (const item of args.items) {
    if (item.kind === ETranscriptKind.User) {
      closeRun(false)
      turns.push({ kind: ETurnKind.User, id: item.id, item })
      after = item
      continue
    }
    if (isAgentSaid(item)) {
      closeRun(false)
      turns.push({ kind: ETurnKind.AgentSaid, id: item.id, item })
      after = item
      continue
    }
    if (item.kind === ETranscriptKind.Notice) {
      closeRun(false)
      turns.push({ kind: ETurnKind.Notice, id: item.id, item })
      after = item
      continue
    }
    if (item.kind === ETranscriptKind.SignIn) {
      closeRun(false)
      turns.push({ kind: ETurnKind.SignIn, id: item.id, item })
      after = item
      continue
    }
    if (item.kind === ETranscriptKind.Request) {
      closeRun(false)
      turns.push({ kind: ETurnKind.Request, id: item.id, item })
      after = item
      continue
    }
    if (item.kind === ETranscriptKind.Rotation) {
      closeRun(false)
      turns.push({ kind: ETurnKind.Rotation, id: item.id, item })
      after = item
      continue
    }
    if (item.kind === ETranscriptKind.Report) {
      closeRun(false)
      turns.push({ kind: ETurnKind.Report, id: item.id, item })
      after = null
      continue
    }
    run.push(item)
  }

  const lastKind = turns.at(-1)?.kind
  const awaitingReply =
    lastKind === ETurnKind.User ||
    lastKind === ETurnKind.AgentSaid ||
    lastKind === ETurnKind.Report ||
    lastKind === ETurnKind.Notice ||
    lastKind === ETurnKind.Rotation
  closeRun(args.working && args.waking !== true && (run.length > 0 || awaitingReply))
  return turns
}

const segmentEndedAt = (segment: Segment): string | undefined =>
  segment.kind === ESegmentKind.Message
    ? segment.item.at
    : segment.kind === ESegmentKind.Work
      ? segment.endedAt
      : segment.at

/** The instant the last turn settled at, which is where a wait on what it left running began. */
export function lastTurnEndedAt(turns: readonly Turn[]): string | undefined {
  const turn = turns.findLast((entry): entry is AgentTurn => entry.kind === ETurnKind.Agent)
  if (turn === undefined) return undefined
  return latestOf([...turn.segments.map(segmentEndedAt), ...turn.spawns.map((spawn) => spawn.at)])
}
