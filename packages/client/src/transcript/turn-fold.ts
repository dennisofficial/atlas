import { ECallState, type ToolCall } from './tool-runs'
import { ECallKind, callKindOf } from './tools/call-kind'
import { diffStatOf, dictatedContentOf, inputOf, str } from './tools/reading'

export enum ETurnPart {
  Work = 'work',
  Message = 'message',
  Images = 'images',
}

export type EditStat = { path: string; added: number; removed: number }

export type TurnPart =
  | {
      kind: ETurnPart.Work
      startedAt?: string | undefined
      stopped: boolean
      unsettled: boolean
      edits: readonly EditStat[]
    }
  | { kind: ETurnPart.Message; at?: string | undefined; streaming: boolean; stopped: boolean }
  | { kind: ETurnPart.Images; at?: string | undefined }

export type FilesChanged = { count: number; added: number; removed: number }

export type TurnFoldSpan = {
  bodyLength: number
  shownWhenFolded: readonly number[]
  startedAt?: string
  endedAt?: string
  durationMs: number
  files: FilesChanged | null
}

const UNSETTLED_CALL_STATES: readonly ECallState[] = [
  ECallState.Pending,
  ECallState.AwaitingApproval,
]

export const isUnsettledCall = (call: ToolCall): boolean =>
  UNSETTLED_CALL_STATES.includes(call.state)

const lineCountOf = (text: string): number => text.replace(/\n$/, '').split('\n').length

export function editStatOf(call: ToolCall): EditStat | null {
  if (callKindOf(call.name) !== ECallKind.Edit) return null
  const input = inputOf(call)
  const path = str(input.path) ?? str(input.file_path) ?? str(input.filePath)
  if (path === undefined) return null
  const diff = call.state === ECallState.Ok ? diffStatOf(call) : null
  if (diff !== null) return { path, ...diff }
  const text = dictatedContentOf(call)
  return { path, added: text === undefined ? 0 : lineCountOf(text), removed: 0 }
}

export function filesChangedOf(edits: readonly EditStat[]): FilesChanged | null {
  const paths = new Set(edits.map((edit) => edit.path))
  if (paths.size === 0) return null
  return {
    count: paths.size,
    added: edits.reduce((total, edit) => total + edit.added, 0),
    removed: edits.reduce((total, edit) => total + edit.removed, 0),
  }
}

const startOf = (part: TurnPart): string | undefined =>
  part.kind === ETurnPart.Work ? part.startedAt : part.at

const isSettledPart = (part: TurnPart): boolean => {
  if (part.kind === ETurnPart.Message) return !part.stopped && !part.streaming
  if (part.kind === ETurnPart.Work) return !part.stopped && !part.unsettled
  return true
}

const spanMsOf = (args: { startedAt: string | undefined; endedAt: string | undefined }): number => {
  const start = Date.parse(args.startedAt ?? '')
  const end = Date.parse(args.endedAt ?? '')
  if (Number.isNaN(start) || Number.isNaN(end)) return 0
  return Math.max(0, end - start)
}

const isCaptionOf = (args: { part: TurnPart | undefined; before: TurnPart | undefined }): boolean =>
  args.part?.kind === ETurnPart.Message && args.before?.kind === ETurnPart.Images

const shownWhenFoldedOf = (body: readonly TurnPart[]): number[] =>
  body.flatMap((part, index) =>
    part.kind === ETurnPart.Images || isCaptionOf({ part, before: body[index - 1] }) ? [index] : [],
  )

/** Where an ended agent turn folds: every part before its final answer, or null when it must stay open. */
export function turnFoldSpanOf(args: {
  parts: readonly TurnPart[]
  running: boolean
}): TurnFoldSpan | null {
  if (args.running) return null
  const answer = args.parts.at(-1)
  if (answer?.kind !== ETurnPart.Message || answer.streaming || answer.stopped) return null
  const body = args.parts.slice(0, -1)
  const first = body[0]
  if (first === undefined || !body.every(isSettledPart)) return null
  const startedAt = startOf(first)
  return {
    bodyLength: body.length,
    shownWhenFolded: shownWhenFoldedOf(body),
    ...(startedAt === undefined ? {} : { startedAt }),
    ...(answer.at === undefined ? {} : { endedAt: answer.at }),
    durationMs: spanMsOf({ startedAt, endedAt: answer.at }),
    files: filesChangedOf(body.flatMap((part) => (part.kind === ETurnPart.Work ? part.edits : []))),
  }
}
