import {
  EEntryKind,
  ETurnClosing,
  ETurnOpening,
  ETurnPart,
  backgroundFoldSpanOf,
  formatElapsed,
  toolsRanEntry,
  turnFoldLabelText,
  turnFoldSpanOf,
  type FilesChanged,
  type KeptCall,
  type TranscriptEntry,
  type TurnFoldSpan,
} from '@dltech/atlas-client/transcript'

import { isRunEntry, isShellEndingWork, partsOf, type PlacedCall, type RunPart } from './run-parts'

export { isRunEntry, isShellEndingWork, partsOf }
export type { RunPart }

export enum EFoldRowKind {
  Fold = 'fold',
  Collapse = 'collapse',
}

export type FoldRow = {
  kind: EFoldRowKind.Fold
  key: string
  label: string
  open: boolean
  files: FilesChanged | null
}

export type FoldCollapseRow = {
  kind: EFoldRowKind.Collapse
  key: string
  foldKey: string
}

export type TurnFold = {
  id: string
  label: string
  span: TurnFoldSpan
  rows: readonly TranscriptEntry[]
}

const REQUEST_KINDS: readonly EEntryKind[] = [EEntryKind.OperatorInput, EEntryKind.OperatorRequest]

export const openingOf = (entry: TranscriptEntry | undefined): ETurnOpening => {
  if (entry === undefined) return ETurnOpening.Prompt
  if (entry.kind === EEntryKind.OperatorSaid && entry.steer) return ETurnOpening.Steer
  if (REQUEST_KINDS.includes(entry.kind)) return ETurnOpening.Request
  return ETurnOpening.Prompt
}

export const closingOf = (entry: TranscriptEntry | undefined): ETurnClosing => {
  if (entry === undefined) return ETurnClosing.End
  if (entry.kind === EEntryKind.OperatorSaid && entry.steer) return ETurnClosing.Steer
  if (REQUEST_KINDS.includes(entry.kind)) return ETurnClosing.Request
  return ETurnClosing.End
}

const keptRowOf = (placed: PlacedCall): TranscriptEntry =>
  toolsRanEntry({
    key: `kept:${placed.call.callId}`,
    openedBy: placed.entry.run.openedBy,
    calls: [placed.call],
  })

const keptRowsOfPart = (args: {
  part: RunPart
  index: number
  keptCalls: readonly KeptCall[]
}): readonly TranscriptEntry[] =>
  args.keptCalls
    .filter((kept) => kept.part === args.index)
    .sort((left, right) => left.call - right.call)
    .flatMap((kept) => {
      const placed = args.part.placed[kept.call]
      return placed === undefined ? [] : [keptRowOf(placed)]
    })

const settledTailOf = (
  parts: readonly RunPart[],
): { body: readonly RunPart[]; answer: RunPart } | null => {
  const tail = parts.at(-1)
  const answer = parts.at(-2)
  if (tail === undefined || answer === undefined) return null
  if (!tail.entries.every(isShellEndingWork)) return null
  if (answer.part.kind !== ETurnPart.Message) return null
  return { body: parts.slice(0, -2), answer }
}

export function turnFoldOf(args: {
  entries: readonly TranscriptEntry[]
  before: TranscriptEntry | undefined
  after: TranscriptEntry | undefined
  running: boolean
  turnDurationMs?: number | undefined
}): TurnFold | null {
  const last = args.entries.at(-1)
  if (last === undefined) return null

  const parts = partsOf(args.entries)
  const tail = parts.at(-1)
  if (tail === undefined) return null

  const closing = closingOf(args.after)
  const span = turnFoldSpanOf({
    parts: parts.map((runPart) => runPart.part),
    running: args.running,
    opening: openingOf(args.before),
    closing,
  })
  const settled = span === null && !args.running ? settledTailOf(parts) : null
  const answered = closing === ETurnClosing.End && tail.part.kind === ETurnPart.Message
  const final =
    span ??
    (settled === null
      ? null
      : backgroundFoldSpanOf({
          body: settled.body.map((runPart) => runPart.part),
          answer: settled.answer.part,
          running: args.running,
          opening: openingOf(args.before),
        }))
  if (final === null) return null

  const body = settled === null ? (answered ? parts.slice(0, -1) : parts) : settled.body
  if (body.length !== final.bodyLength) return null

  const rows = body.flatMap((runPart, index) =>
    final.shownWhenFolded.includes(index)
      ? runPart.entries
      : keptRowsOfPart({ part: runPart, index, keptCalls: final.keptCalls }),
  )
  const answer = settled !== null ? settled.answer.entries : answered ? tail.entries : []
  const durationMs = final.durationMs > 0 ? final.durationMs : (args.turnDurationMs ?? 0)

  return {
    id: `fold:${args.entries[0]?.key ?? last.key}`,
    label: turnFoldLabelText({ label: final.label, duration: formatElapsed(durationMs) }),
    span: final,
    rows: [...rows, ...answer],
  }
}

export function foldedRowsOf<T extends { key: string }>(args: {
  rows: readonly T[]
  entryOf: (row: T) => TranscriptEntry | undefined
  rowOf: (entry: TranscriptEntry) => T
  running: boolean
  openFolds: ReadonlySet<string>
  foldRowOf: (fold: TurnFold, open: boolean) => T
  collapseRowOf?: ((foldKey: string) => T) | undefined
  before?: TranscriptEntry | undefined
  after?: TranscriptEntry | undefined
}): readonly T[] {
  const out: T[] = []
  let run: T[] = []
  let before = args.before

  const flush = (after: TranscriptEntry | undefined, atTail: boolean): void => {
    const start = run
    run = []
    if (start.length === 0) return

    const entries = start.flatMap((row) => args.entryOf(row) ?? [])
    const fold = turnFoldOf({
      entries,
      before,
      after,
      running: args.running && atTail,
      ...(after?.kind === EEntryKind.TurnEnded ? { turnDurationMs: after.durationMs } : {}),
    })
    if (fold === null) {
      out.push(...start)
      return
    }
    const open = args.openFolds.has(fold.id)
    out.push(args.foldRowOf(fold, open))
    out.push(...(open ? start : fold.rows.map(args.rowOf)))
    if (open && args.collapseRowOf !== undefined) out.push(args.collapseRowOf(fold.id))
  }

  args.rows.forEach((row, index) => {
    const entry = args.entryOf(row)
    if (entry !== undefined && (isRunEntry(entry) || isShellEndingWork(entry))) {
      if (run.length === 0) {
        const previous = args.rows[index - 1]
        before = previous === undefined ? args.before : args.entryOf(previous)
      }
      run.push(row)
      return
    }
    flush(entry, false)
    out.push(row)
  })
  flush(args.after, true)

  return out
}
