import {
  editStatOf,
  EEntryKind,
  ETurnPart,
  formatElapsed,
  isUnsettledCall,
  turnFoldSpanOf,
  type EditStat,
  type TurnPart,
} from '@dltech/atlas-client/transcript'

import {
  EMessageAuthor,
  ERowKind,
  type FoldRow,
  type MessageRow,
  type ThreadRow,
  type WorkRow,
} from './row-types'

type RunRow = MessageRow | WorkRow | Extract<ThreadRow, { kind: ERowKind.Images }>

const FOLD_PREFIX = 'fold:'

const isRunRow = (row: ThreadRow): row is RunRow => {
  if (row.kind === ERowKind.Work || row.kind === ERowKind.Images) return true
  return row.kind === ERowKind.Message && row.author === EMessageAuthor.Atlas && row.report !== true
}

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
      stopped: row.items.some((item) => item.kind === EEntryKind.ModelThought && item.stopped),
      unsettled: isUnsettledWork(row),
      edits: editsOf(row),
    }
  }
  if (row.kind === ERowKind.Images) return { kind: ETurnPart.Images }
  return {
    kind: ETurnPart.Message,
    at: row.at,
    streaming: row.streaming,
    stopped: row.stopped === true,
  }
}

const foldedRunOf = (args: {
  run: readonly RunRow[]
  running: boolean
  openFolds: ReadonlySet<string>
}): readonly ThreadRow[] => {
  const answer = args.run.at(-1)
  if (answer === undefined) return args.run
  const span = turnFoldSpanOf({ parts: args.run.map(partOf), running: args.running })
  if (span === null) return args.run
  const id = `${FOLD_PREFIX}${answer.id}`
  const open = args.openFolds.has(id)
  const fold: FoldRow = {
    kind: ERowKind.Fold,
    id,
    open,
    elapsed: formatElapsed(span.durationMs),
    files: span.files,
  }
  const body = args.run.slice(0, -1)
  const shown = span.shownWhenFolded.flatMap((index) => body[index] ?? [])
  return open ? [fold, ...body, answer] : [fold, ...shown, answer]
}

export function foldedRowsOf(args: {
  rows: readonly ThreadRow[]
  running: boolean
  openFolds: ReadonlySet<string>
}): readonly ThreadRow[] {
  const folded: ThreadRow[] = []
  let run: RunRow[] = []

  const flush = (endsRows: boolean) => {
    folded.push(
      ...foldedRunOf({ run, running: args.running && endsRows, openFolds: args.openFolds }),
    )
    run = []
  }

  for (const row of args.rows) {
    if (isRunRow(row)) {
      run.push(row)
      continue
    }
    flush(false)
    folded.push(row)
  }
  flush(true)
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
