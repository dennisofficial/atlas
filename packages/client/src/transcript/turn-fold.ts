import { ECallState, type ToolCall } from './tool-runs'
import { ECallKind, callKindOf } from './tools/call-kind'
import { diffStatOf, dictatedContentOf, inputOf, str } from './tools/reading'
import { keptCallsOf } from './turn-fold-calls'
import { retainedReplyIndexes } from './turn-fold-replies'

export enum ETurnPart {
  Work = 'work',
  Message = 'message',
  Images = 'images',
}

export enum ETurnOpening {
  Prompt = 'prompt',
  Steer = 'steer',
  Request = 'request',
}

export enum ETurnClosing {
  End = 'end',
  Steer = 'steer',
  Request = 'request',
}

export enum ETurnFoldLabel {
  Working = 'working',
  Worked = 'worked',
  Continued = 'continued',
  Stopped = 'stopped',
}

export type EditStat = { path: string; added: number; removed: number }

export type FoldCall = { name: string; failed: boolean }

export type TurnPart =
  | {
      kind: ETurnPart.Work
      startedAt?: string | undefined
      endedAt?: string | undefined
      stopped: boolean
      unsettled: boolean
      edits: readonly EditStat[]
      calls: readonly FoldCall[]
    }
  | {
      kind: ETurnPart.Message
      at?: string | undefined
      text: string
      streaming: boolean
      stopped: boolean
    }
  | { kind: ETurnPart.Images; at?: string | undefined }

export type KeptCall = { part: number; call: number }

export type FilesChanged = { count: number; added: number; removed: number }

export type TurnFoldSpan = {
  label: ETurnFoldLabel
  bodyLength: number
  shownWhenFolded: readonly number[]
  keptCalls: readonly KeptCall[]
  endsOnStoppedWork: boolean
  startedAt?: string | undefined
  endedAt?: string | undefined
  durationMs: number
  files: FilesChanged | null
}

export type TurnFoldArgs = {
  parts: readonly TurnPart[]
  running: boolean
  opening: ETurnOpening
  closing: ETurnClosing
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

const endOf = (part: TurnPart): string | undefined =>
  part.kind === ETurnPart.Work ? (part.endedAt ?? part.startedAt) : part.at

const isStoppedPart = (part: TurnPart): boolean =>
  part.kind === ETurnPart.Images ? false : part.stopped

const blocksFold = (part: TurnPart): boolean => {
  if (part.kind === ETurnPart.Work) return part.unsettled
  if (part.kind === ETurnPart.Message) return part.streaming
  return false
}

const spanMsOf = (args: { startedAt: string | undefined; endedAt: string | undefined }): number => {
  const start = Date.parse(args.startedAt ?? '')
  const end = Date.parse(args.endedAt ?? '')
  if (Number.isNaN(start) || Number.isNaN(end)) return 0
  return Math.max(0, end - start)
}

const latestEndOf = (parts: readonly TurnPart[]): string | undefined => {
  let latest: { raw: string; ms: number } | undefined
  for (const part of parts) {
    const raw = endOf(part)
    if (raw === undefined) continue
    const ms = Date.parse(raw)
    if (Number.isNaN(ms)) continue
    if (latest === undefined || ms > latest.ms) latest = { raw, ms }
  }
  return latest?.raw
}

const isCaptionOf = (args: { part: TurnPart | undefined; before: TurnPart | undefined }): boolean =>
  args.part?.kind === ETurnPart.Message && args.before?.kind === ETurnPart.Images

const shownWhenFoldedOf = (body: readonly TurnPart[]): number[] =>
  body.flatMap((part, index) =>
    part.kind === ETurnPart.Images || isCaptionOf({ part, before: body[index - 1] }) ? [index] : [],
  )

type AnswerPart = Extract<TurnPart, { kind: ETurnPart.Message }>

type FoldSelection = {
  body: readonly TurnPart[]
  answer: AnswerPart | undefined
  stopped: boolean
  endsOnStoppedWork: boolean
}

const endedSelectionOf = (args: TurnFoldArgs): FoldSelection | null => {
  const last = args.parts.at(-1)
  if (last === undefined) return null
  if (args.closing !== ETurnClosing.End) {
    const stopped = isStoppedPart(last)
    return {
      body: args.parts,
      answer: undefined,
      stopped,
      endsOnStoppedWork: stopped && last.kind === ETurnPart.Work,
    }
  }
  if (last.kind === ETurnPart.Work) {
    if (!last.stopped) return null
    return { body: args.parts, answer: undefined, stopped: true, endsOnStoppedWork: true }
  }
  if (last.kind !== ETurnPart.Message || last.streaming) return null
  return {
    body: args.parts.slice(0, -1),
    answer: last,
    stopped: last.stopped,
    endsOnStoppedWork: false,
  }
}

const selectionOf = (args: TurnFoldArgs): FoldSelection | null =>
  args.running ? null : endedSelectionOf(args)

const labelOf = (args: { stopped: boolean; opening: ETurnOpening }): ETurnFoldLabel => {
  if (args.stopped) return ETurnFoldLabel.Stopped
  return args.opening === ETurnOpening.Prompt ? ETurnFoldLabel.Worked : ETurnFoldLabel.Continued
}

export function turnFoldSpanOf(args: TurnFoldArgs): TurnFoldSpan | null {
  const selection = selectionOf(args)
  if (selection === null) return null
  const body = selection.body
  const first = body[0]
  if (first === undefined) return null
  if (!body.some((part) => part.kind === ETurnPart.Work)) return null
  if (body.some(blocksFold)) return null
  const span = spanOf({ ...selection, opening: args.opening, closing: args.closing })
  return body.length - span.shownWhenFolded.length <= 1 ? null : span
}

export function backgroundFoldSpanOf(args: {
  body: readonly TurnPart[]
  answer: TurnPart | undefined
  running: boolean
  keepUnsettled?: boolean
  opening: ETurnOpening
}): TurnFoldSpan {
  const last = args.answer ?? args.body.at(-1)
  const stopped = last !== undefined && isStoppedPart(last)
  const keep = args.body.flatMap((part, index) => {
    if (part.kind === ETurnPart.Message && (args.running || part.streaming || !args.answer))
      return [index]
    if (part.kind === ETurnPart.Work && part.unsettled && (!args.running || args.keepUnsettled))
      return [index]
    return []
  })
  const span = spanOf({
    body: args.body,
    opening: args.opening,
    keep,
    closing: ETurnClosing.End,
    answer: args.answer?.kind === ETurnPart.Message ? args.answer : undefined,
    stopped,
    endsOnStoppedWork: stopped && last?.kind === ETurnPart.Work,
  })
  return args.running ? { ...span, label: ETurnFoldLabel.Working } : span
}

function spanOf(
  args: FoldSelection & {
    opening: ETurnOpening
    closing: ETurnClosing
    keep?: readonly number[]
  },
): TurnFoldSpan {
  const { body, stopped, answer } = args
  const first = body[0]
  const startedAt = first === undefined ? undefined : startOf(first)
  const endedAt = answer === undefined ? latestEndOf(body) : answer.at
  const retained = retainedReplyIndexes({
    body,
    closing: args.closing,
    answer,
    stopped,
  })
  const visible = new Set([...shownWhenFoldedOf(body), ...retained, ...(args.keep ?? [])])
  const shownWhenFolded = [...visible].sort((left, right) => left - right)
  return {
    label: labelOf({ stopped, opening: args.opening }),
    bodyLength: body.length,
    shownWhenFolded,
    keptCalls: keptCallsOf(body),
    endsOnStoppedWork: args.endsOnStoppedWork,
    ...(startedAt === undefined ? {} : { startedAt }),
    ...(endedAt === undefined ? {} : { endedAt }),
    durationMs: spanMsOf({ startedAt, endedAt }),
    files: filesChangedOf(body.flatMap((part) => (part.kind === ETurnPart.Work ? part.edits : []))),
  }
}

export function turnFoldLabelText(args: { label: ETurnFoldLabel; duration: string }): string {
  if (args.label === ETurnFoldLabel.Working) return 'Working'
  if (args.label === ETurnFoldLabel.Stopped) {
    return args.duration === '' ? 'You stopped' : `You stopped after ${args.duration}`
  }
  const verb = args.label === ETurnFoldLabel.Worked ? 'Worked' : 'Continued'
  return args.duration === '' ? verb : `${verb} for ${args.duration}`
}
