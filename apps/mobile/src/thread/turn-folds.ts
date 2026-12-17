import {
  backgroundFoldSpanOf,
  backgroundRunsOf,
  ETurnClosing,
  ETurnOpening,
  turnFoldSpanOf,
  type TurnFoldSpan,
} from '@dltech/atlas-client/transcript'

import {
  backgroundKindOf,
  backgroundRunRowsOf,
  backgroundAgentsOf,
  isSettledNotice,
} from './background-fold'
import { cardsIn } from './spawn-groups'
import {
  collapsedWorkRowsOf,
  foldCollapseRowOf,
  foldRowOf,
  foldedBodyOf,
  partOf,
  FOLD_PREFIX,
  type RunRow,
} from './fold-body'
import { EMessageAuthor, ERowKind, type ThreadRow } from './row-types'

const EMPTY_ANSWERS: ReadonlySet<string> = new Set()

const isRunRow = (row: ThreadRow): row is RunRow => {
  if (row.kind === ERowKind.Work || row.kind === ERowKind.Images) return true
  return row.kind === ERowKind.Message && row.author === EMessageAuthor.Atlas && row.report !== true
}

const runsThrough = (row: ThreadRow): boolean => isRunRow(row) || isSettledNotice(row)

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

const settledSpanOf = (args: {
  parts: readonly RunRow[]
  answer: RunRow | undefined
  running: boolean
  opening: ETurnOpening
}): TurnFoldSpan | null =>
  args.answer === undefined
    ? null
    : backgroundFoldSpanOf({
        body: args.parts.filter((row) => row !== args.answer).map(partOf),
        answer: partOf(args.answer),
        running: args.running,
        opening: args.opening,
        keepUnsettled: true,
      })

const settledAnswerOf = (parts: readonly RunRow[]): RunRow | undefined => {
  const tail = parts.at(-1)
  if (tail === undefined || tail.kind !== ERowKind.Message || tail.streaming) return undefined
  return tail
}

const foldedRunOf = (args: {
  run: readonly ThreadRow[]
  running: boolean
  openFolds: ReadonlySet<string>
  opening: ETurnOpening
  closing: ETurnClosing
}): readonly ThreadRow[] => {
  const last = args.run.at(-1)
  const source = args.run[0]
  if (last === undefined || source === undefined) return args.run
  const parts = args.run.filter(isRunRow)
  const settled = !args.running && args.run.some(isSettledNotice)
  const answer = settled ? settledAnswerOf(parts) : undefined
  const span =
    turnFoldSpanOf({
      parts: parts.map(partOf),
      running: args.running,
      opening: args.opening,
      closing: args.closing,
    }) ?? settledSpanOf({ parts, answer, running: args.running, opening: args.opening })
  if (span === null) return args.run
  const id = `${FOLD_PREFIX}${source.id}`
  const fold = foldRowOf({
    id,
    span,
    open: args.openFolds.has(id),
    hiddenFrom: source.id,
    hiddenTo: last.id,
  })
  if (fold.open) return [fold, ...collapsedWorkRowsOf(args.run), foldCollapseRowOf(id)]
  const body = parts.slice(0, span.bodyLength)
  const answerRows = parts.slice(span.bodyLength)
  return [fold, ...foldedBodyOf({ span, body }), ...answerRows]
}

const foldedPlainRowsOf = (args: {
  rows: readonly ThreadRow[]
  running: boolean
  openFolds: ReadonlySet<string>
  opening: ETurnOpening
  closing: ETurnClosing
}): ThreadRow[] => {
  const folded: ThreadRow[] = []
  let run: ThreadRow[] = []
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
    if (runsThrough(row)) {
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
