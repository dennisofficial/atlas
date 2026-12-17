import {
  ECallState,
  EEntryKind,
  ETurnPart,
  editStatOf,
  isUnsettledCall,
  type FoldCall,
  type ModelSaidEntry,
  type ToolCall,
  type TranscriptEntry,
  type ToolsRanEntry,
  type TurnPart,
} from '@dltech/atlas-client/transcript'

export type PlacedCall = { entry: ToolsRanEntry; call: ToolCall }

export type RunPart = {
  part: TurnPart
  entries: readonly TranscriptEntry[]
  placed: readonly PlacedCall[]
}

const RUN_KINDS: readonly EEntryKind[] = [
  EEntryKind.ModelThought,
  EEntryKind.ToolsRan,
  EEntryKind.ModelSaid,
]

export const isRunEntry = (entry: TranscriptEntry): boolean => RUN_KINDS.includes(entry.kind)

export const isShellEndingWork = (entry: TranscriptEntry): boolean =>
  entry.kind === EEntryKind.BackgroundShellEnded && !entry.failed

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
    if (isShellEndingWork(entry)) {
      flush()
      parts.push(workPartOf([entry]))
      continue
    }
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
