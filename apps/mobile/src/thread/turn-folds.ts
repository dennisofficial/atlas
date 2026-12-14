import {
  ECallState,
  editStatOf,
  EEntryKind,
  ETurnClosing,
  ETurnOpening,
  ETurnPart,
  formatElapsed,
  isUnsettledCall,
  turnFoldLabelText,
  turnFoldSpanOf,
  workSummaryOf,
  type EditStat,
  type FoldCall,
  type ToolCall,
  type TurnFoldSpan,
  type TurnPart,
} from '@dltech/atlas-client/transcript'

import {
  EMessageAuthor,
  ERowKind,
  type FoldRow,
  type MessageRow,
  type ThreadRow,
  type WorkItem,
  type WorkRow,
} from './row-types'
import { stepsOf } from './work-rows'

type RunRow = MessageRow | WorkRow | Extract<ThreadRow, { kind: ERowKind.Images }>

const FOLD_PREFIX = 'fold:'
const KEPT_PREFIX = 'kept:'

const isRunRow = (row: ThreadRow): row is RunRow => {
  if (row.kind === ERowKind.Work || row.kind === ERowKind.Images) return true
  return row.kind === ERowKind.Message && row.author === EMessageAuthor.Atlas && row.report !== true
}

const toolCallsOf = (row: WorkRow): readonly ToolCall[] =>
  row.items.flatMap((item) => (item.kind === EEntryKind.ToolsRan ? item.run.calls : []))

const callsOf = (row: WorkRow): readonly FoldCall[] =>
  toolCallsOf(row).map((call) => ({ name: call.name, failed: call.state === ECallState.Failed }))

const editsOf = (row: WorkRow): EditStat[] =>
  row.items.flatMap((item) =>
    item.kind === EEntryKind.ToolsRan
      ? item.run.calls.flatMap((call) => editStatOf(call) ?? [])
      : [],
  )

const isUnsettledWork = (row: WorkRow): boolean =>
  row.running ||
  row.items.some(
    (item) => item.kind === EEntryKind.ToolsRan && item.run.calls.some(isUnsettledCall),
  )

const partOf = (row: RunRow): TurnPart => {
  if (row.kind === ERowKind.Work) {
    return {
      kind: ETurnPart.Work,
      startedAt: row.startedAt,
      endedAt: row.endedAt,
      stopped: row.items.some((item) => item.kind === EEntryKind.ModelThought && item.stopped),
      unsettled: isUnsettledWork(row),
      edits: editsOf(row),
      calls: callsOf(row),
    }
  }
  if (row.kind === ERowKind.Images) return { kind: ETurnPart.Images }
  return {
    kind: ETurnPart.Message,
    at: row.at,
    text: row.text,
    streaming: row.streaming,
    stopped: row.stopped === true,
  }
}

const isRequestRow = (row: ThreadRow | undefined): boolean =>
  row?.kind === ERowKind.Notice && row.request === true

const openingOf = (row: ThreadRow | undefined): ETurnOpening => {
  if (row?.kind === ERowKind.Message && row.steer) return ETurnOpening.Steer
  if (isRequestRow(row)) return ETurnOpening.Request
  return ETurnOpening.Prompt
}

const closingOf = (row: ThreadRow | undefined): ETurnClosing => {
  if (row?.kind === ERowKind.Message && row.steer) return ETurnClosing.Steer
  if (isRequestRow(row)) return ETurnClosing.Request
  return ETurnClosing.End
}

const keptWorkRowOf = (args: { row: WorkRow; indexes: readonly number[] }): WorkRow | undefined => {
  const calls = toolCallsOf(args.row)
  const kept = args.indexes.flatMap((index) => calls[index] ?? [])
  const first = kept[0]
  if (first === undefined) return undefined
  const id = `${KEPT_PREFIX}${args.row.id}`
  const items: WorkItem[] = [
    {
      kind: EEntryKind.ToolsRan,
      id,
      run: { key: id, openedBy: first.callId, calls: kept },
      streaming: false,
    },
  ]
  return {
    kind: ERowKind.Work,
    id,
    items,
    summary: workSummaryOf(stepsOf(items)),
    running: false,
    durationMs: args.row.durationMs,
    startedAt: args.row.startedAt,
    endedAt: args.row.endedAt,
  }
}

const foldedBodyOf = (args: { span: TurnFoldSpan; body: readonly RunRow[] }): ThreadRow[] => {
  const whole = new Map<number, RunRow>()
  for (const index of args.span.shownWhenFolded) {
    const row = args.body[index]
    if (row !== undefined) whole.set(index, row)
  }
  if (args.span.endsOnStoppedWork) {
    const index = args.body.length - 1
    const row = args.body[index]
    if (row !== undefined) whole.set(index, row)
  }
  const keptByPart = new Map<number, number[]>()
  for (const kept of args.span.keptCalls) {
    if (whole.has(kept.part)) continue
    const indexes = keptByPart.get(kept.part) ?? []
    indexes.push(kept.call)
    keptByPart.set(kept.part, indexes)
  }
  const rows: ThreadRow[] = []
  for (let index = 0; index < args.body.length; index += 1) {
    const row = args.body[index]
    if (row === undefined) continue
    const wholeRow = whole.get(index)
    if (wholeRow !== undefined) {
      rows.push(wholeRow)
      continue
    }
    if (row.kind !== ERowKind.Work) continue
    const keptRow = keptWorkRowOf({ row, indexes: keptByPart.get(index) ?? [] })
    if (keptRow !== undefined) rows.push(keptRow)
  }
  return rows
}

const foldedRunOf = (args: {
  run: readonly RunRow[]
  running: boolean
  openFolds: ReadonlySet<string>
  opening: ETurnOpening
  closing: ETurnClosing
}): readonly ThreadRow[] => {
  const last = args.run.at(-1)
  if (last === undefined) return args.run
  const span = turnFoldSpanOf({
    parts: args.run.map(partOf),
    running: args.running,
    opening: args.opening,
    closing: args.closing,
  })
  if (span === null) return args.run
  const id = `${FOLD_PREFIX}${last.id}`
  const open = args.openFolds.has(id)
  const fold: FoldRow = {
    kind: ERowKind.Fold,
    id,
    open,
    label: turnFoldLabelText({ label: span.label, duration: formatElapsed(span.durationMs) }),
    files: span.files,
  }
  const body = args.run.slice(0, span.bodyLength)
  const answer = args.run.slice(span.bodyLength)
  if (open) return [fold, ...body, ...answer]
  return [fold, ...foldedBodyOf({ span, body }), ...answer]
}

export function foldedRowsOf(args: {
  rows: readonly ThreadRow[]
  running: boolean
  openFolds: ReadonlySet<string>
}): readonly ThreadRow[] {
  const folded: ThreadRow[] = []
  let run: RunRow[] = []
  let start = 0

  const flush = (closingRow: ThreadRow | undefined, endsRows: boolean) => {
    if (run.length > 0) {
      folded.push(
        ...foldedRunOf({
          run,
          running: args.running && endsRows,
          openFolds: args.openFolds,
          opening: openingOf(args.rows[start - 1]),
          closing: closingOf(closingRow),
        }),
      )
    }
    run = []
  }

  for (let index = 0; index < args.rows.length; index += 1) {
    const row = args.rows[index]
    if (row === undefined) continue
    if (isRunRow(row)) {
      if (run.length === 0) start = index
      run.push(row)
      continue
    }
    flush(row, false)
    folded.push(row)
  }
  flush(undefined, true)
  return folded
}

export const foldHidingRowOf = (args: {
  rows: readonly ThreadRow[]
  visible: readonly ThreadRow[]
  rowId: string
}): string | undefined => {
  if (args.visible.some((row) => row.id === args.rowId)) return undefined
  const positions = new Map(args.rows.map((row, index) => [row.id, index]))
  const position = positions.get(args.rowId)
  if (position === undefined) return undefined
  const fold = args.visible.find((row) => {
    if (row.kind !== ERowKind.Fold) return false
    const answer = positions.get(row.id.slice(FOLD_PREFIX.length))
    return answer !== undefined && answer >= position
  })
  return fold?.id
}
