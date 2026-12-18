import {
  backgroundFoldSpanOf,
  backgroundRunsOf,
  EBackgroundRow,
  eventIdOfEntryKey,
  type BackgroundRun as Run,
  type TurnFoldSpan,
} from '@dltech/atlas-client/transcript'

import { isLiveTurn } from './is-live-turn'
import { DOCK_ROW_ID, EFeedRow, type FeedRow } from './transcript-spawn-feed'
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
  hasWork: boolean
}

export type BackgroundRun = {
  id: string
  rows: readonly FeedRow[]
  running: boolean
  fold: BackgroundFold | null
}

export type FoldedBackgroundRun = BackgroundRun & { fold: BackgroundFold }

export const foldedRunOf = (run: BackgroundRun): FoldedBackgroundRun | null =>
  run.fold === null ? null : { ...run, fold: run.fold }

const lastMessageIn = (turn: AgentTurn) =>
  turn.segments.findLast((segment) => segment.kind === ESegmentKind.Message)

function backgroundKindOf(args: { row: FeedRow; answers: ReadonlySet<string> }): EBackgroundRow {
  const { row } = args
  if (row.kind === EFeedRow.Spawns) {
    return row.id === DOCK_ROW_ID ? EBackgroundRow.Dock : EBackgroundRow.Boundary
  }
  const { turn } = row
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
    opening: openingOf(previous?.kind === EFeedRow.Turn ? previous.turn : undefined),
  })
  const work = segments.filter((segment) => segment.kind === ESegmentKind.Work)
  const shown = new Set(span.shownWhenFolded)
  segments.forEach((segment, index) => {
    if (segment.kind === ESegmentKind.Browser && segment.item.group.failed) shown.add(index)
  })
  return {
    body,
    rows: foldRowsOf({ body: segments, shown, keptCalls: span.keptCalls }),
    answer,
    span,
    hasWork: work.length > 0,
  }
}

const hasLiveTurn = (run: Run<FeedRow>): boolean =>
  run.rows.some((row) => row.kind === EFeedRow.Turn && isLiveTurn(row.turn))

const stillRunning = (args: { run: Run<FeedRow>; working: boolean }): boolean =>
  args.run.running || (args.working && args.run.answer === undefined && hasLiveTurn(args.run))

export const absorbsShellEnding = (row: FeedRow): boolean =>
  row.kind === EFeedRow.Turn &&
  row.turn.kind === ETurnKind.Notice &&
  row.turn.item.shellEnded === true

function foldNeededOf(args: {
  run: Run<FeedRow>
  previous: FeedRow | undefined
}): BackgroundFold | null {
  if (args.run.running) return null
  if (!args.run.rows.some(absorbsShellEnding)) return null
  const fold = foldOf(args)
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
  }).map((run, index, runs) => {
    const running = stillRunning({ run, working: args.running })
    return {
      id: run.rows[0]?.id ?? DOCK_ROW_ID,
      rows: run.rows,
      running,
      fold: foldNeededOf({ run: { ...run, running }, previous: runs[index - 1]?.rows.at(-1) }),
    }
  })
}
