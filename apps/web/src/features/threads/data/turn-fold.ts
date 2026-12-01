import { EToolKind, EToolState } from '@dltech/atlas-ui/ai/tool'
import {
  ETurnPart,
  turnFoldSpanOf,
  type EditStat,
  type FilesChanged,
  type TurnPart,
} from '@dltech/atlas-client/transcript'

import { ETranscriptKind } from './transcript-kind'
import { EEditBody } from './transcript-edit-body'
import type { ToolCallItem } from './transcript-tools'
import {
  ESegmentKind,
  type AgentTurn,
  type MessageSegment,
  type Segment,
  type WorkSegment,
} from './transcript-turns'
import { workStopped } from './work-stopped'

export type { FilesChanged }

export type TurnFold = {
  body: Segment[]
  shownWhenFolded: Segment[]
  answer: MessageSegment
  startedAt?: string
  endedAt?: string
  durationMs: number
  files: FilesChanged | null
}

const UNSETTLED_STATES: readonly EToolState[] = [EToolState.Running, EToolState.AwaitingApproval]

const callsOf = (segment: WorkSegment): ToolCallItem[] =>
  segment.items.flatMap((item) => (item.kind === ETranscriptKind.Tools ? item.calls : []))

function editStatOf(call: ToolCallItem): EditStat | null {
  if (call.kind !== EToolKind.Edit || call.path === undefined) return null
  const path = call.path
  if (call.change?.kind === EEditBody.Diff) {
    return { path, added: call.change.added, removed: call.change.removed }
  }
  if (call.change?.kind === EEditBody.Content) return { path, added: call.change.total, removed: 0 }
  return { path, added: 0, removed: 0 }
}

function partOf(segment: Segment): TurnPart {
  if (segment.kind === ESegmentKind.Message) {
    return {
      kind: ETurnPart.Message,
      at: segment.item.at,
      streaming: segment.item.streaming,
      stopped: segment.item.stopped === true,
    }
  }
  if (segment.kind === ESegmentKind.Images) return { kind: ETurnPart.Images, at: segment.at }
  const calls = callsOf(segment)
  return {
    kind: ETurnPart.Work,
    startedAt: segment.startedAt,
    stopped: workStopped(segment.items),
    unsettled: calls.some((call) => UNSETTLED_STATES.includes(call.state)),
    edits: calls.flatMap((call) => editStatOf(call) ?? []),
  }
}

export function turnFoldOf(turn: AgentTurn): TurnFold | null {
  const answer = turn.segments.at(-1)
  if (answer?.kind !== ESegmentKind.Message || !answer.final) return null
  const span = turnFoldSpanOf({ parts: turn.segments.map(partOf), running: turn.running })
  if (span === null) return null
  const body = turn.segments.slice(0, span.bodyLength)
  return {
    body,
    shownWhenFolded: span.shownWhenFolded.flatMap((index) => body[index] ?? []),
    answer,
    ...(span.startedAt === undefined ? {} : { startedAt: span.startedAt }),
    ...(span.endedAt === undefined ? {} : { endedAt: span.endedAt }),
    durationMs: span.durationMs,
    files: span.files,
  }
}
