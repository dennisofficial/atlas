import { EToolKind, EToolState } from '@dltech/atlas-ui/ai/tool'
import {
  ETurnClosing,
  ETurnFoldLabel,
  ETurnOpening,
  ETurnPart,
  turnFoldSpanOf,
  type EditStat,
  type FilesChanged,
  type FoldCall,
  type KeptCall,
  type TurnPart,
} from '@dltech/atlas-client/transcript'

import { ETranscriptKind } from './transcript-kind'
import { EEditBody } from './transcript-edit-body'
import type { ToolCallItem } from './transcript-tools'
import {
  ESegmentKind,
  ETurnKind,
  type AgentTurn,
  type Segment,
  type Turn,
  type WorkSegment,
} from './transcript-turns'
import { workStopped } from './work-stopped'

export type { FilesChanged }

export type FoldRow = { kind: 'segment'; segment: Segment } | { kind: 'call'; call: ToolCallItem }

export type TurnFold = {
  label: ETurnFoldLabel
  body: Segment[]
  shownWhenFolded: Segment[]
  rows: FoldRow[]
  visibleTail: Segment[]
  endsOnStoppedWork: boolean
  startedAt?: string
  endedAt?: string
  durationMs: number
  files: FilesChanged | null
}

export type TurnFoldNeighbours = { opening?: ETurnOpening; closing?: ETurnClosing }

const UNSETTLED_STATES: readonly EToolState[] = [EToolState.Running, EToolState.AwaitingApproval]

const callsOf = (segment: WorkSegment): ToolCallItem[] =>
  segment.items.flatMap((item) => (item.kind === ETranscriptKind.Tools ? item.calls : []))

const foldCallOf = (call: ToolCallItem): FoldCall => ({
  name: call.name ?? call.label,
  failed: call.state === EToolState.Error,
})

function editStatOf(call: ToolCallItem): EditStat | null {
  if (call.kind !== EToolKind.Edit || call.path === undefined) return null
  const path = call.path
  if (call.change?.kind === EEditBody.Diff) {
    return { path, added: call.change.added, removed: call.change.removed }
  }
  if (call.change?.kind === EEditBody.Content) return { path, added: call.change.total, removed: 0 }
  return { path, added: 0, removed: 0 }
}

export function turnPartOf(segment: Segment): TurnPart {
  if (segment.kind === ESegmentKind.Message) {
    return {
      kind: ETurnPart.Message,
      at: segment.item.at,
      text: segment.item.text,
      streaming: segment.item.streaming,
      stopped: segment.item.stopped === true,
    }
  }
  if (segment.kind === ESegmentKind.Images) return { kind: ETurnPart.Images, at: segment.at }
  if (segment.kind === ESegmentKind.Browser) {
    return {
      kind: ETurnPart.Work,
      startedAt: segment.at,
      endedAt: segment.at,
      stopped: false,
      unsettled: segment.item.group.running,
      edits: [],
      calls: [],
    }
  }
  const calls = callsOf(segment)
  return {
    kind: ETurnPart.Work,
    startedAt: segment.startedAt,
    endedAt: segment.endedAt,
    stopped: workStopped(segment.items),
    unsettled: calls.some((call) => UNSETTLED_STATES.includes(call.state)),
    edits: calls.flatMap((call) => editStatOf(call) ?? []),
    calls: calls.map(foldCallOf),
  }
}

export function foldRowsOf(args: {
  body: readonly Segment[]
  shown: ReadonlySet<number>
  keptCalls: readonly KeptCall[]
}): FoldRow[] {
  const rows: FoldRow[] = []
  args.body.forEach((segment, part) => {
    if (args.shown.has(part)) {
      rows.push({ kind: 'segment', segment })
      return
    }
    if (segment.kind !== ESegmentKind.Work) return
    const calls = callsOf(segment)
    for (const kept of args.keptCalls) {
      if (kept.part !== part) continue
      const call = calls[kept.call]
      if (call !== undefined) rows.push({ kind: 'call', call })
    }
  })
  return rows
}

export const openingOf = (previous: Turn | undefined): ETurnOpening => {
  if (previous?.kind === ETurnKind.User && previous.item.steer === true) return ETurnOpening.Steer
  if (previous?.kind === ETurnKind.Request) return ETurnOpening.Request
  return ETurnOpening.Prompt
}

const closingOf = (next: Turn | undefined): ETurnClosing => {
  if (next?.kind === ETurnKind.User && next.item.steer === true) return ETurnClosing.Steer
  if (next?.kind === ETurnKind.Request) return ETurnClosing.Request
  return ETurnClosing.End
}

export function turnFoldOf(turn: AgentTurn, neighbours: TurnFoldNeighbours = {}): TurnFold | null {
  const span = turnFoldSpanOf({
    parts: turn.segments.map(turnPartOf),
    running: turn.running,
    opening: neighbours.opening ?? ETurnOpening.Prompt,
    closing: neighbours.closing ?? ETurnClosing.End,
  })
  if (span === null) return null
  const body = turn.segments.slice(0, span.bodyLength)
  const shown = new Set(span.shownWhenFolded)
  turn.segments.forEach((segment, index) => {
    if (segment.kind === ESegmentKind.Browser && segment.item.group.failed) shown.add(index)
  })
  return {
    label: span.label,
    body,
    shownWhenFolded: [...shown]
      .sort((left, right) => left - right)
      .flatMap((index) => body[index] ?? []),
    rows: foldRowsOf({ body, shown, keptCalls: span.keptCalls }),
    visibleTail: turn.segments.slice(span.bodyLength),
    endsOnStoppedWork: span.endsOnStoppedWork,
    ...(span.startedAt === undefined ? {} : { startedAt: span.startedAt }),
    ...(span.endedAt === undefined ? {} : { endedAt: span.endedAt }),
    durationMs: span.durationMs,
    files: span.files,
  }
}

export function turnFoldsOf(turns: readonly Turn[]): ReadonlyMap<string, TurnFold | null> {
  const folds = new Map<string, TurnFold | null>()
  turns.forEach((turn, index) => {
    if (turn.kind !== ETurnKind.Agent) return
    folds.set(
      turn.id,
      turnFoldOf(turn, {
        opening: openingOf(turns[index - 1]),
        closing: closingOf(turns[index + 1]),
      }),
    )
  })
  return folds
}
