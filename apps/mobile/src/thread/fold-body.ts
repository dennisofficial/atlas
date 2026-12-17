import {
  ECallState,
  EEntryKind,
  editStatOf,
  formatElapsed,
  isUnsettledCall,
  ETurnPart,
  turnFoldLabelText,
  workSummaryOf,
  type EditStat,
  type FoldCall,
  type ToolCall,
  type TurnFoldSpan,
  type TurnPart,
} from '@dltech/atlas-client/transcript'

import {
  ERowKind,
  type FoldCollapseRow,
  type FoldRow,
  type ImagesRow,
  type MessageRow,
  type ThreadRow,
  type WorkItem,
  type WorkRow,
} from './row-types'
import { stepsOf } from './work-rows'

export const FOLD_PREFIX = 'fold:'
const KEPT_PREFIX = 'kept:'

export type RunRow = WorkRow | ImagesRow | MessageRow

export const toolCallsOf = (row: WorkRow): readonly ToolCall[] =>
  row.items.flatMap((item) => (item.kind === EEntryKind.ToolsRan ? item.run.calls : []))

export const callsOf = (row: WorkRow): readonly FoldCall[] =>
  toolCallsOf(row).map((call) => ({ name: call.name, failed: call.state === ECallState.Failed }))

export const editsOf = (row: WorkRow): EditStat[] =>
  row.items.flatMap((item) =>
    item.kind === EEntryKind.ToolsRan
      ? item.run.calls.flatMap((call) => editStatOf(call) ?? [])
      : [],
  )

export const isUnsettledWork = (row: WorkRow): boolean =>
  row.running ||
  row.items.some(
    (item) => item.kind === EEntryKind.ToolsRan && item.run.calls.some(isUnsettledCall),
  )

export const partOf = (row: RunRow): TurnPart => {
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

export const collapsedWorkRowsOf = (rows: readonly ThreadRow[]): ThreadRow[] =>
  rows.map((row) =>
    row.kind === ERowKind.Work && row.running ? { ...row, startsCollapsed: true as const } : row,
  )

export const foldCollapseRowOf = (foldId: string): FoldCollapseRow => ({
  kind: ERowKind.FoldCollapse,
  id: `${foldId}:collapse`,
  foldId,
})

export const foldRowOf = (args: {
  id: string
  span: TurnFoldSpan
  open: boolean
  hiddenFrom: string
  hiddenTo: string
}): FoldRow => ({
  kind: ERowKind.Fold,
  id: args.id,
  open: args.open,
  label: turnFoldLabelText({
    label: args.span.label,
    duration: formatElapsed(args.span.durationMs),
  }),
  files: args.span.files,
  hiddenFrom: args.hiddenFrom,
  hiddenTo: args.hiddenTo,
})

export const foldedBodyOf = (args: {
  span: TurnFoldSpan
  body: readonly RunRow[]
}): ThreadRow[] => {
  const whole = new Set(args.span.shownWhenFolded)
  if (args.span.endsOnStoppedWork) whole.add(args.body.length - 1)
  const keptByRow = new Map<number, number[]>()
  for (const kept of args.span.keptCalls) {
    const row = kept.part
    if (whole.has(row)) continue
    keptByRow.set(row, [...(keptByRow.get(row) ?? []), kept.call])
  }
  const rows: ThreadRow[] = []
  for (let index = 0; index < args.body.length; index += 1) {
    const row = args.body[index]
    if (row === undefined) continue
    if (whole.has(index)) {
      rows.push(row)
      continue
    }
    if (row.kind !== ERowKind.Work) continue
    const keptRow = keptWorkRowOf({ row, indexes: keptByRow.get(index) ?? [] })
    if (keptRow !== undefined) rows.push(keptRow)
  }
  return rows
}
