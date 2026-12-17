import {
  backgroundFoldSpanOf,
  backgroundRunsOf,
  EBackgroundRow,
  ECardMemberKind,
  eventIdOfEntryKey,
  type BackgroundRun as Run,
  type TurnFoldSpan,
} from '@dltech/atlas-client/transcript'

import { DOCK_ROW_ID, EFeedRow, type FeedRow, type WebCardMember } from './transcript-spawn-feed'
import { foldRowsOf, openingOf, turnPartOf, type FoldRow } from './turn-fold'
import { ESegmentKind, ETurnKind, type AgentTurn, type Segment } from './transcript-turns'

export type PlacedSegment = {
  turnId: string
  segment: Segment
}

type BackgroundFold = {
  body: readonly PlacedSegment[]
  rows: readonly FoldRow[]
  answer: PlacedSegment | undefined
  span: TurnFoldSpan
  live: string | undefined
  hasWork: boolean
}

export type BackgroundRun = {
  id: string
  rows: readonly FeedRow[]
  cards: readonly WebCardMember[]
  running: boolean
  fold: BackgroundFold | null
}

export type FoldedBackgroundRun = BackgroundRun & { fold: BackgroundFold }

export const foldedRunOf = (run: BackgroundRun): FoldedBackgroundRun | null =>
  run.fold === null ? null : { ...run, fold: run.fold }

const cardAgentIdsOf = (row: FeedRow): readonly string[] => {
  if (row.kind === EFeedRow.Spawns)
    return row.members.flatMap((member) =>
      member.kind === ECardMemberKind.Agent ? [member.item.agentId] : [],
    )
  return row.turn.kind === ETurnKind.Report ? [row.turn.item.agentId] : []
}

const lastMessageIn = (turn: AgentTurn) =>
  turn.segments.findLast((segment) => segment.kind === ESegmentKind.Message)

function backgroundKindOf(args: { row: FeedRow; answers: ReadonlySet<string> }): EBackgroundRow {
  const { row } = args
  if (row.kind === EFeedRow.Spawns) {
    return row.id === DOCK_ROW_ID ? EBackgroundRow.Dock : EBackgroundRow.Card
  }
  const { turn } = row
  if (turn.kind === ETurnKind.Report) {
    return turn.item.attachments?.length || turn.item.failed
      ? EBackgroundRow.Boundary
      : EBackgroundRow.Report
  }
  if (turn.kind === ETurnKind.Notice) {
    return turn.item.shellEnded === true ? EBackgroundRow.Settled : EBackgroundRow.Boundary
  }
  if (turn.kind !== ETurnKind.Agent) return EBackgroundRow.Boundary
  const message = lastMessageIn(turn)
  if (message && args.answers.has(eventIdOfEntryKey(message.item.id))) return EBackgroundRow.Answer
  return turn.segments.at(-1)?.kind === ESegmentKind.Message
    ? EBackgroundRow.Message
    : EBackgroundRow.Work
}

const foldOf = (args: { run: Run<FeedRow>; previous: FeedRow | undefined }): BackgroundFold => {
  const { run, previous } = args
  const answerTurn = run.answer?.kind === EFeedRow.Turn ? run.answer.turn : undefined
  const message = answerTurn?.kind === ETurnKind.Agent ? lastMessageIn(answerTurn) : undefined
  const answer = message && answerTurn ? { turnId: answerTurn.id, segment: message } : undefined
  const body = run.rows.flatMap((row) => {
    if (row.kind !== EFeedRow.Turn || row.turn.kind !== ETurnKind.Agent) return []
    const { turn } = row
    return turn.segments
      .filter((segment) => segment !== message)
      .map((segment) => ({ turnId: turn.id, segment }))
  })
  const segments = body.map(({ segment }) => segment)
  const span = backgroundFoldSpanOf({
    body: segments.map(turnPartOf),
    answer: message === undefined ? undefined : turnPartOf(message),
    running: run.running,
    opening: openingOf(previous?.kind === EFeedRow.Turn ? previous.turn : undefined),
  })
  const work = segments.filter((segment) => segment.kind === ESegmentKind.Work)
  const latest = work.findLast((segment) => segment.running) ?? work.at(-1)
  const shown = new Set(span.shownWhenFolded)
  segments.forEach((segment, index) => {
    if (segment.kind === ESegmentKind.Browser && segment.item.group.failed) shown.add(index)
  })
  return {
    body,
    rows: foldRowsOf({ body: segments, shown, keptCalls: span.keptCalls }),
    answer,
    span,
    live: latest?.summary.live ?? latest?.summary.actions,
    hasWork: work.length > 0,
  }
}

export const absorbsShellEnding = (row: FeedRow): boolean =>
  row.kind === EFeedRow.Turn &&
  row.turn.kind === ETurnKind.Notice &&
  row.turn.item.shellEnded === true

function foldNeededOf(args: {
  run: Run<FeedRow>
  previous: FeedRow | undefined
}): BackgroundFold | null {
  const fold = foldOf(args)
  if (args.run.cards.length > 0) return fold
  if (!args.run.rows.some(absorbsShellEnding)) return null
  return fold.hasWork || args.run.answer !== undefined ? fold : null
}

export function backgroundFeedRunsOf(args: {
  rows: readonly FeedRow[]
  answers: ReadonlySet<string>
  running: boolean
}): BackgroundRun[] {
  return backgroundRunsOf({
    rows: args.rows,
    running: args.running,
    kindOf: (row) => backgroundKindOf({ row, answers: args.answers }),
    agentsOf: cardAgentIdsOf,
  }).map((run, index, runs) => {
    const anchor = run.answer ?? run.cards[0] ?? run.rows[0]
    return {
      id: anchor?.id ?? DOCK_ROW_ID,
      rows: run.rows,
      cards: run.cards.flatMap((row) => (row.kind === EFeedRow.Spawns ? row.members : [])),
      running: run.running,
      fold: foldNeededOf({ run, previous: runs[index - 1]?.rows.at(-1) }),
    }
  })
}
