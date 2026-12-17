import {
  backgroundRunsOf,
  ETurnClosing,
  ETurnOpening,
  turnFoldSpanOf,
} from '@dltech/atlas-client/transcript'

import { backgroundKindOf, backgroundRunRowsOf, backgroundAgentsOf } from './background-fold'
import { cardsIn } from './spawn-groups'
import { foldRowOf, foldedBodyOf, partOf, FOLD_PREFIX, type RunRow } from './fold-body'
import { EMessageAuthor, ERowKind, type ThreadRow } from './row-types'

const EMPTY_ANSWERS: ReadonlySet<string> = new Set()

const isRunRow = (row: ThreadRow): row is RunRow => {
  if (row.kind === ERowKind.Work || row.kind === ERowKind.Images) return true
  return row.kind === ERowKind.Message && row.author === EMessageAuthor.Atlas && row.report !== true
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
  const source = args.run[0]
  const fold = foldRowOf({
    id,
    span,
    open: args.openFolds.has(id),
    hiddenFrom: source?.id ?? last.id,
    hiddenTo: last.id,
  })
  const body = args.run.slice(0, span.bodyLength)
  const answer = args.run.slice(span.bodyLength)
  if (fold.open) return [fold, ...body, ...answer]
  return [fold, ...foldedBodyOf({ span, body }), ...answer]
}

const foldedPlainRowsOf = (args: {
  rows: readonly ThreadRow[]
  running: boolean
  openFolds: ReadonlySet<string>
  opening: ETurnOpening
  closing: ETurnClosing
}): ThreadRow[] => {
  const folded: ThreadRow[] = []
  let run: RunRow[] = []
  let start = 0

  const flush = (closingRow: ThreadRow | undefined, endsRows: boolean) => {
    if (run.length === 0) return
    const opening = start === 0 ? args.opening : openingOf(args.rows[start - 1])
    const closing = endsRows ? args.closing : closingOf(closingRow)
    folded.push(
      ...foldedRunOf({
        run,
        running: args.running && endsRows,
        openFolds: args.openFolds,
        opening,
        closing,
      }),
    )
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

export function foldedRowsOf(args: {
  rows: readonly ThreadRow[]
  running: boolean
  openFolds: ReadonlySet<string>
  answerIds?: ReadonlySet<string> | undefined
}): readonly ThreadRow[] {
  const answerIds = args.answerIds ?? EMPTY_ANSWERS
  const runs = backgroundRunsOf({
    rows: args.rows,
    kindOf: (row) => backgroundKindOf({ row, answerIds }),
    agentsOf: backgroundAgentsOf,
    running: args.running,
  })
  return runs.flatMap((run, index) => {
    const opening = openingOf(runs[index - 1]?.rows.at(-1))
    const openFolds = args.openFolds
    if (run.cards.length === 0) {
      const closing = closingOf(runs[index + 1]?.rows[0])
      return foldedPlainRowsOf({ ...run, opening, closing, openFolds })
    }
    return backgroundRunRowsOf({ ...run, opening, openFolds, cards: cardsIn(run.cards) })
  })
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
    const from = row.hiddenFrom === undefined ? undefined : positions.get(row.hiddenFrom)
    const to =
      row.hiddenTo === undefined
        ? positions.get(row.id.slice(FOLD_PREFIX.length))
        : positions.get(row.hiddenTo)
    if (to === undefined) return false
    if (from === undefined) return to >= position
    return position >= from && position <= to
  })
  return fold?.id
}
