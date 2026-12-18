import {
  backgroundRunsOf,
  EBackgroundRow,
  EEntryKind,
  eventIdOfEntryKey,
  type TranscriptEntry,
  type TurnFoldSpan,
} from '@dltech/atlas-client/transcript'

import { EFoldRowKind, foldedRowsOf, isShellEndingWork } from '../../../store/turn-folds'
import type { TranscriptRow } from '../transcript-entries'
import { DOCK_KEY, ESpawnDisplayKind, type SpawnDisplayEntry } from './spawn-entries'

type Row = SpawnDisplayEntry

const entryOfRow = (row: TranscriptRow): TranscriptEntry | undefined =>
  row.kind === ESpawnDisplayKind.Entry ? row.entry : undefined

const isCardRow = (row: Row): row is Extract<Row, { kind: ESpawnDisplayKind.Group }> =>
  row.kind === ESpawnDisplayKind.Group

const backgroundKindOf = (args: { row: Row; answerIds: ReadonlySet<string> }): EBackgroundRow => {
  const { row, answerIds } = args
  if (isCardRow(row)) return row.key === DOCK_KEY ? EBackgroundRow.Dock : EBackgroundRow.Boundary
  const entry = row.entry
  if (entry.kind === EEntryKind.ModelThought || entry.kind === EEntryKind.ToolsRan) {
    return EBackgroundRow.Work
  }
  if (entry.kind === EEntryKind.ModelSaid) {
    return answerIds.has(eventIdOfEntryKey(entry.key))
      ? EBackgroundRow.Answer
      : EBackgroundRow.Message
  }
  if (entry.kind === EEntryKind.TurnEnded) return EBackgroundRow.Footer
  if (isShellEndingWork(entry)) return EBackgroundRow.Settled
  return EBackgroundRow.Boundary
}

const collapseRowOf = (foldKey: string): TranscriptRow => ({
  kind: EFoldRowKind.Collapse,
  key: `${foldKey}:collapse`,
  foldKey,
})

const foldRowOfTurn = (args: {
  fold: { id: string; label: string; span: TurnFoldSpan }
  open: boolean
}): TranscriptRow => ({
  kind: EFoldRowKind.Fold,
  key: args.fold.id,
  label: args.fold.label,
  open: args.open,
  files: args.fold.span.files,
})

const turnsOf = (args: {
  rows: readonly Row[]
  running: boolean
  openFolds: ReadonlySet<string>
  before?: TranscriptEntry | undefined
  after?: TranscriptEntry | undefined
}): readonly TranscriptRow[] =>
  foldedRowsOf<TranscriptRow>({
    rows: args.rows,
    entryOf: entryOfRow,
    rowOf: (entry) => ({ kind: ESpawnDisplayKind.Entry, key: entry.key, entry }),
    running: args.running,
    openFolds: args.openFolds,
    before: args.before,
    after: args.after,
    foldRowOf: (fold, open) => foldRowOfTurn({ fold, open }),
    collapseRowOf,
  })

export function backgroundFoldRowsOf(args: {
  rows: readonly Row[]
  running: boolean
  answerIds: ReadonlySet<string>
  openFolds: ReadonlySet<string>
}): readonly TranscriptRow[] {
  if (!args.rows.some(isCardRow)) {
    return turnsOf({ rows: args.rows, running: args.running, openFolds: args.openFolds })
  }

  const runs = backgroundRunsOf({
    rows: args.rows,
    running: args.running,
    kindOf: (row) => backgroundKindOf({ row, answerIds: args.answerIds }),
  })
  const rows: TranscriptRow[] = []
  runs.forEach((run, index) => {
    if (run.rows.some(isCardRow)) {
      rows.push(...run.rows)
      return
    }
    const previous = runs[index - 1]?.rows.at(-1)
    const next = runs[index + 1]?.rows[0]
    rows.push(
      ...turnsOf({
        rows: run.rows,
        running: run.running,
        openFolds: args.openFolds,
        before: previous === undefined ? undefined : entryOfRow(previous),
        after: next === undefined ? undefined : entryOfRow(next),
      }),
    )
  })
  return rows
}
