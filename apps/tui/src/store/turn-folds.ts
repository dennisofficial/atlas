import {
  ECallState,
  EEntryKind,
  ETurnClosing,
  ETurnOpening,
  ETurnPart,
  editStatOf,
  formatElapsed,
  isUnsettledCall,
  toolsRanEntry,
  turnFoldLabelText,
  turnFoldSpanOf,
  type FilesChanged,
  type FoldCall,
  type KeptCall,
  type ModelSaidEntry,
  type ToolCall,
  type TranscriptEntry,
  type ToolsRanEntry,
  type TurnFoldSpan,
  type TurnPart,
} from '@dltech/atlas-client/transcript'

export enum EFoldRowKind {
  Fold = 'fold',
}

export type FoldRow = {
  kind: EFoldRowKind.Fold
  key: string
  label: string
  open: boolean
  files: FilesChanged | null
}

export type TurnFold = {
  id: string
  label: string
  span: TurnFoldSpan
  rows: readonly TranscriptEntry[]
}

type PlacedCall = { entry: ToolsRanEntry; call: ToolCall }

type RunPart = {
  part: TurnPart
  entries: readonly TranscriptEntry[]
  placed: readonly PlacedCall[]
}

const RUN_KINDS: readonly EEntryKind[] = [
  EEntryKind.ModelThought,
  EEntryKind.ToolsRan,
  EEntryKind.ModelSaid,
]

const REQUEST_KINDS: readonly EEntryKind[] = [EEntryKind.OperatorInput, EEntryKind.OperatorRequest]

export const isRunEntry = (entry: TranscriptEntry): boolean => RUN_KINDS.includes(entry.kind)

const isWorkEntry = (entry: TranscriptEntry): boolean =>
  entry.kind === EEntryKind.ModelThought || entry.kind === EEntryKind.ToolsRan

const failedCall = (call: ToolCall): boolean =>
  call.state === ECallState.Failed || call.state === ECallState.Denied

const timeOf = (call: ToolCall): string | null => call.at

const settledTimeOf = (call: ToolCall): string | null => call.settledAt ?? call.at

const firstTimeOf = (placed: readonly PlacedCall[]): string | undefined => {
  for (const { call } of placed) {
    const at = timeOf(call)
    if (at !== null) return at
  }
  return undefined
}

const lastTimeOf = (placed: readonly PlacedCall[]): string | undefined => {
  for (let index = placed.length - 1; index >= 0; index -= 1) {
    const placedCall = placed[index]
    if (placedCall === undefined) continue
    const at = settledTimeOf(placedCall.call)
    if (at !== null) return at
  }
  return undefined
}

const unsettledEntryOf = (entry: TranscriptEntry): boolean => {
  if (entry.kind === EEntryKind.ModelThought) return entry.streaming
  if (entry.kind !== EEntryKind.ToolsRan) return false
  return entry.streaming || entry.run.calls.some(isUnsettledCall)
}

const stoppedWorkOf = (entries: readonly TranscriptEntry[]): boolean =>
  entries.some((entry) => entry.kind === EEntryKind.ModelThought && entry.interrupted)

function workPartOf(entries: readonly TranscriptEntry[]): RunPart {
  const placed = entries.flatMap((entry) =>
    entry.kind === EEntryKind.ToolsRan
      ? entry.run.calls.map((call): PlacedCall => ({ entry, call }))
      : [],
  )
  const calls: FoldCall[] = placed.map(({ call }) => ({
    name: call.name,
    failed: failedCall(call),
  }))
  const edits = placed.flatMap(({ call }) => editStatOf(call) ?? [])
  const startedAt = firstTimeOf(placed)
  const endedAt = lastTimeOf(placed)

  return {
    part: {
      kind: ETurnPart.Work,
      ...(startedAt === undefined ? {} : { startedAt }),
      ...(endedAt === undefined ? {} : { endedAt }),
      stopped: stoppedWorkOf(entries),
      unsettled: entries.some(unsettledEntryOf),
      edits,
      calls,
    },
    entries,
    placed,
  }
}

const messagePartOf = (entry: ModelSaidEntry): RunPart => ({
  part: {
    kind: ETurnPart.Message,
    text: entry.text,
    streaming: entry.streaming,
    stopped: entry.stopped === true || entry.interrupted,
  },
  entries: [entry],
  placed: [],
})

export function partsOf(entries: readonly TranscriptEntry[]): readonly RunPart[] {
  const parts: RunPart[] = []
  let work: TranscriptEntry[] = []
  const flush = (): void => {
    if (work.length === 0) return
    parts.push(workPartOf(work))
    work = []
  }

  for (const entry of entries) {
    if (isWorkEntry(entry)) {
      work.push(entry)
      continue
    }
    flush()
    if (entry.kind === EEntryKind.ModelSaid) parts.push(messagePartOf(entry))
  }
  flush()
  return parts
}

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
  if (span === null) return null

  const answered = closing === ETurnClosing.End && tail.part.kind === ETurnPart.Message
  const body = answered ? parts.slice(0, -1) : parts
  if (body.length !== span.bodyLength) return null

  const rows = body.flatMap((runPart, index) =>
    span.shownWhenFolded.includes(index)
      ? runPart.entries
      : keptRowsOfPart({ part: runPart, index, keptCalls: span.keptCalls }),
  )
  const answer = answered ? tail.entries : []
  const durationMs = span.durationMs > 0 ? span.durationMs : (args.turnDurationMs ?? 0)

  return {
    id: `fold:${last.key}`,
    label: turnFoldLabelText({ label: span.label, duration: formatElapsed(durationMs) }),
    span,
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
  }

  args.rows.forEach((row, index) => {
    const entry = args.entryOf(row)
    if (entry !== undefined && isRunEntry(entry)) {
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
