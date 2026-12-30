import type { ReportItem, SpawnItem } from './transcript-agents'
import type { TranscriptRow } from './transcript-item-types'
import { ETranscriptKind } from './transcript-kind'
import {
  latestOf,
  segmentsOf,
  withBrowserFolding,
  withRunningTail,
} from './transcript-turn-segments'
import {
  ESegmentKind,
  ETurnKind,
  type AgentItem,
  type AgentTurn,
  type ItemOf,
  type Segment,
  type Turn,
  type TurnItem,
} from './transcript-turn-types'

export { ESegmentKind, ETurnKind }
export type {
  AgentSaidTurn,
  AgentTurn,
  BrowserSegment,
  MessageSegment,
  NoticeTurn,
  ReportTurn,
  RequestTurn,
  RotationTurn,
  Segment,
  SignInTurn,
  Turn,
  UserTurn,
  WorkItem,
  WorkSegment,
} from './transcript-turn-types'

export const WORKING_TURN_ID = 'working'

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

const isAgentSaid = (item: TranscriptRow): item is AgentItem =>
  item.kind === ETranscriptKind.Agent && item.sender !== undefined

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
