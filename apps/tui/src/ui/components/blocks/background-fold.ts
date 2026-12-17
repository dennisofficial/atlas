import {
  backgroundFoldSpanOf,
  backgroundRunsOf,
  cardMemberRunning,
  EBackgroundRow,
  EEntryKind,
  ETurnPart,
  eventIdOfEntryKey,
  formatElapsed,
  turnFoldLabelText,
  type CardMember,
  type TranscriptEntry,
  type TurnFoldSpan,
} from '@dltech/atlas-client/transcript'

import {
  EFoldRowKind,
  foldedRowsOf,
  isShellEndingWork,
  openingOf,
  partsOf,
  type FoldRow,
} from '../../../store/turn-folds'
import type { TranscriptRow } from '../transcript-entries'
import { visibleBackgroundBodyOf } from './background-fold-body'
import {
  absorbedReportOf,
  agentsOfRow,
  cardAgentIdsOf,
  entryOfRow,
  isCardRow,
  isReportEntry,
  partOfRow,
  type Row,
} from './background-fold-shared'
import { DOCK_KEY, ESpawnDisplayKind } from './spawn-entries'

const backgroundKindOf = (args: { row: Row; answerIds: ReadonlySet<string> }): EBackgroundRow => {
  const { row, answerIds } = args
  if (isCardRow(row)) return row.key === DOCK_KEY ? EBackgroundRow.Dock : EBackgroundRow.Card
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
  if (isReportEntry(entry)) return EBackgroundRow.Report
  if (isShellEndingWork(entry)) return EBackgroundRow.Settled
  return EBackgroundRow.Boundary
}

const settledRow = (row: Row): boolean => {
  const entry = entryOfRow(row)
  return entry !== undefined && isShellEndingWork(entry)
}

const settledCard = (row: Row): boolean =>
  isCardRow(row) &&
  row.key !== DOCK_KEY &&
  row.members.every((member) => !cardMemberRunning(member))

const membersOfCards = (
  cards: readonly Extract<Row, { kind: ESpawnDisplayKind.Group }>[],
): CardMember[] => {
  const seen = new Set<string>()
  const members: CardMember[] = []
  for (const card of cards) {
    for (const member of card.members) {
      if (seen.has(member.item.id)) continue
      seen.add(member.item.id)
      members.push(member)
    }
  }
  return members
}

const foldRowOf = (args: { id: string; span: TurnFoldSpan; open: boolean }): FoldRow => ({
  kind: EFoldRowKind.Fold,
  key: args.id,
  label: turnFoldLabelText({
    label: args.span.label,
    duration: formatElapsed(args.span.durationMs),
  }),
  open: args.open,
  files: args.span.files,
})

const consolidatedOf = (args: {
  run: { rows: readonly Row[]; cards: readonly Row[]; answer: Row | undefined; running: boolean }
  openFolds: ReadonlySet<string>
  opening: ReturnType<typeof openingOf>
}): TranscriptRow[] | null => {
  const { run } = args
  if (run.running) return null
  if (run.cards.length === 0) return null
  if (!run.rows.every((row) => !isCardRow(row) || settledCard(row))) return null

  const answerRow = run.answer
  const answerIndex = answerRow === undefined ? run.rows.length : run.rows.indexOf(answerRow)
  if (answerIndex < 0) return null
  const body = run.rows.slice(0, answerIndex)
  const cards = run.cards.filter(isCardRow)
  const agentIds = cardAgentIdsOf(cards)
  const parts = body.flatMap((row) => {
    const part = partOfRow(row)
    return part === undefined ? [] : [part]
  })
  const id = `fold:bg:${run.rows[0]?.key ?? 'run'}`
  const aggregate: Row = {
    kind: ESpawnDisplayKind.Group,
    key: `spawn-group:bg:${id}`,
    members: membersOfCards(cards),
  }
  const late = run.rows.slice(answerIndex + 1)
  if (!parts.some((part) => part.kind === ETurnPart.Work)) {
    if (!answerRow) return null
    const group = cards.length === 1 ? (cards[0] ?? aggregate) : aggregate
    return [
      ...body.filter((row) => !isCardRow(row)),
      group,
      answerRow,
      ...late.filter((row) => !isCardRow(row) && !settledRow(row)),
    ]
  }
  const answerEntry = answerRow === undefined ? undefined : entryOfRow(answerRow)
  const answerPart =
    answerEntry?.kind === EEntryKind.ModelSaid ? partsOf([answerEntry])[0]?.part : undefined
  const span = backgroundFoldSpanOf({
    body: parts,
    answer: answerPart,
    opening: args.opening,
  })

  const open = args.openFolds.has(id)
  const footer = run.rows.map(entryOfRow).find((entry) => entry?.kind === EEntryKind.TurnEnded)
  const fold = foldRowOf({
    id,
    span: span.durationMs === 0 && footer ? { ...span, durationMs: footer.durationMs } : span,
    open,
  })
  if (open) return [fold, ...run.rows, collapseRowOf(id)]

  const visible = visibleBackgroundBodyOf({ rows: body, span, agentIds })
  const visibleLate = late.filter(
    (row) => !isCardRow(row) && !settledRow(row) && !absorbedReportOf({ row, agentIds }),
  )
  return answerRow === undefined
    ? [fold, ...visible, aggregate]
    : [fold, ...visible, aggregate, answerRow, ...visibleLate]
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
    agentsOf: agentsOfRow,
  })
  const rows: TranscriptRow[] = []
  runs.forEach((run, index) => {
    const previous = runs[index - 1]?.rows.at(-1)
    const next = runs[index + 1]?.rows[0]
    const before = previous === undefined ? undefined : entryOfRow(previous)
    const after = next === undefined ? undefined : entryOfRow(next)
    const opening = openingOf(before)

    if (!run.rows.some(isCardRow)) {
      rows.push(
        ...turnsOf({
          rows: run.rows,
          running: run.running,
          openFolds: args.openFolds,
          before,
          after,
        }),
      )
      return
    }

    const consolidated = consolidatedOf({ run, openFolds: args.openFolds, opening })
    rows.push(...(consolidated ?? run.rows))
  })
  return rows
}
