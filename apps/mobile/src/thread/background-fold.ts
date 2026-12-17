import {
  EBackgroundRow,
  type ETurnOpening,
  backgroundFoldSpanOf,
  eventIdOfEntryKey,
} from '@dltech/atlas-client/transcript'

import {
  EMessageAuthor,
  ERowKind,
  type CardRow,
  type MessageRow,
  type ThreadRow,
} from './row-types'
import {
  FOLD_PREFIX,
  collapsedWorkRowsOf,
  foldCollapseRowOf,
  foldRowOf,
  foldedBodyOf,
  partOf,
  type RunRow,
} from './fold-body'
import { aggregateGroupRowOf } from './spawn-groups'

const isCardRow = (row: ThreadRow): row is CardRow =>
  row.kind === ERowKind.Spawn || row.kind === ERowKind.Shell

export const isSettledNotice = (row: ThreadRow): boolean =>
  row.kind === ERowKind.Notice && row.shellEnded === true

export const backgroundKindOf = (args: {
  row: ThreadRow
  answerIds: ReadonlySet<string>
}): EBackgroundRow => {
  const { row } = args
  if (row.kind === ERowKind.Work || row.kind === ERowKind.Images) return EBackgroundRow.Work
  if (isCardRow(row)) return EBackgroundRow.Card
  if (row.kind === ERowKind.Notice) {
    if (row.report === true) return EBackgroundRow.Report
    return row.shellEnded === true ? EBackgroundRow.Settled : EBackgroundRow.Boundary
  }
  if (row.kind !== ERowKind.Message) return EBackgroundRow.Boundary
  if (row.author === EMessageAuthor.You) return EBackgroundRow.Boundary
  if (row.report === true) return EBackgroundRow.Boundary
  if (row.senderSessionId !== undefined) return EBackgroundRow.Boundary
  if (args.answerIds.has(eventIdOfEntryKey(row.id))) return EBackgroundRow.Answer
  return EBackgroundRow.Message
}

export const backgroundAgentsOf = (row: ThreadRow): readonly string[] => {
  if (row.kind === ERowKind.Spawn) return row.agentId === '' ? [] : [row.agentId]
  if (row.kind === ERowKind.Notice && row.report === true && row.agentId !== undefined) {
    return [row.agentId]
  }
  return []
}

const isBodyRow = (row: ThreadRow): row is RunRow =>
  row.kind === ERowKind.Work ||
  row.kind === ERowKind.Images ||
  (row.kind === ERowKind.Message && row.report !== true)

const answerRowOf = (row: ThreadRow | undefined): MessageRow | undefined =>
  row?.kind === ERowKind.Message && row.streaming !== true ? row : undefined

const groupedWithoutWorkOf = (args: {
  rows: readonly ThreadRow[]
  cards: readonly CardRow[]
  answer: MessageRow | undefined
}): ThreadRow[] => {
  const answer = args.answer
  if (answer === undefined || args.cards.length === 0) return [...args.rows]
  const group = aggregateGroupRowOf({ members: args.cards, answerId: answer.id })
  const rows = args.rows.filter((row) => !isCardRow(row))
  rows.splice(rows.indexOf(answer), 0, group)
  return rows
}

export const backgroundRunRowsOf = (args: {
  rows: readonly ThreadRow[]
  cards: readonly CardRow[]
  answer: ThreadRow | undefined
  openFolds: ReadonlySet<string>
  running: boolean
  opening: ETurnOpening
}): ThreadRow[] => {
  const first = args.rows[0]
  const last = args.rows.at(-1)
  if (first === undefined || last === undefined) return []
  const answer = answerRowOf(args.answer)
  const body = args.rows.filter((row): row is RunRow => isBodyRow(row) && row !== answer)
  const settledLate = answer !== undefined && args.rows.some(isSettledNotice)
  if (!body.some((row) => row.kind === ERowKind.Work) && !settledLate) {
    return groupedWithoutWorkOf({ rows: args.rows, cards: args.cards, answer })
  }
  const span = backgroundFoldSpanOf({
    body: body.map(partOf),
    answer: answer === undefined ? undefined : partOf(answer),
    running: args.running,
    opening: args.opening,
    keepUnsettled: true,
  })
  const anchor = answer?.id ?? (args.running ? first.id : last.id)
  const id = `${FOLD_PREFIX}${first.id}`
  const fold = foldRowOf({
    id,
    span,
    open: args.openFolds.has(id),
    hiddenFrom: first.id,
    hiddenTo: last.id,
  })
  if (fold.open) return [fold, ...collapsedWorkRowsOf(args.rows), foldCollapseRowOf(id)]
  const group = aggregateGroupRowOf({ members: args.cards, answerId: anchor })
  return [fold, ...foldedBodyOf({ span, body }), group, ...(answer === undefined ? [] : [answer])]
}
