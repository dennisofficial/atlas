import { EToolKind, EToolState } from '@dltech/atlas-ui/ai/tool'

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

export type FilesChanged = { count: number; added: number; removed: number }

export type TurnFold = {
  body: Segment[]
  answer: MessageSegment
  startedAt?: string
  endedAt?: string
  files: FilesChanged | null
}

const UNSETTLED_STATES: readonly EToolState[] = [EToolState.Running, EToolState.AwaitingApproval]

const workSegmentsOf = (segments: readonly Segment[]): WorkSegment[] =>
  segments.filter((segment): segment is WorkSegment => segment.kind === ESegmentKind.Work)

const callsOf = (segments: readonly Segment[]): ToolCallItem[] =>
  workSegmentsOf(segments).flatMap((segment) =>
    segment.items.flatMap((item) => (item.kind === ETranscriptKind.Tools ? item.calls : [])),
  )

const startOf = (segment: Segment): string | undefined => {
  if (segment.kind === ESegmentKind.Work) return segment.startedAt
  if (segment.kind === ESegmentKind.Message) return segment.item.at
  return segment.at
}

const isSettledBody = (body: readonly Segment[]): boolean =>
  body.every((segment) => {
    if (segment.kind === ESegmentKind.Message) return segment.item.stopped !== true
    if (segment.kind === ESegmentKind.Work) return !workStopped(segment.items)
    return true
  }) && callsOf(body).every((call) => !UNSETTLED_STATES.includes(call.state))

export function filesChangedOf(segments: readonly Segment[]): FilesChanged | null {
  const paths = new Set<string>()
  let added = 0
  let removed = 0
  for (const call of callsOf(segments)) {
    if (call.kind !== EToolKind.Edit || call.path === undefined) continue
    paths.add(call.path)
    if (call.change?.kind === EEditBody.Diff) {
      added += call.change.added
      removed += call.change.removed
    }
    if (call.change?.kind === EEditBody.Content) added += call.change.total
  }
  return paths.size === 0 ? null : { count: paths.size, added, removed }
}

export function turnFoldOf(turn: AgentTurn): TurnFold | null {
  if (turn.running) return null
  const answer = turn.segments.at(-1)
  if (answer?.kind !== ESegmentKind.Message || !answer.final) return null
  if (answer.item.streaming || answer.item.stopped === true) return null
  const body = turn.segments.slice(0, -1)
  const first = body[0]
  if (first === undefined || !isSettledBody(body)) return null
  const startedAt = startOf(first)
  return {
    body,
    answer,
    ...(startedAt === undefined ? {} : { startedAt }),
    ...(answer.item.at === undefined ? {} : { endedAt: answer.item.at }),
    files: filesChangedOf(body),
  }
}
