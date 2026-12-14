import {
  EEntryKind,
  EWorkStep,
  type TranscriptEntry,
  type WorkSegmentSummary,
  type WorkStep,
  workCallOf,
  workSummaryOf,
} from '@dltech/atlas-client/transcript'

const BOUNDARIES: ReadonlySet<EEntryKind> = new Set([EEntryKind.OperatorSaid, EEntryKind.TurnEnded])

export const lowerFirst = (text: string): string =>
  `${text.charAt(0).toLowerCase()}${text.slice(1)}`

export function stepsSinceBoundary(args: {
  entries: readonly TranscriptEntry[]
  index: number
  cwd: string
}): readonly WorkStep[] {
  const steps: WorkStep[] = []
  for (let cursor = args.index - 1; cursor >= 0; cursor -= 1) {
    const entry = args.entries[cursor]
    if (entry === undefined) break
    if (BOUNDARIES.has(entry.kind)) break
    if (entry.kind === EEntryKind.ToolsRan) {
      for (const call of entry.run.calls) {
        steps.push({ kind: EWorkStep.Call, call: workCallOf({ call, cwd: args.cwd }) })
      }
      continue
    }
    if (entry.kind === EEntryKind.ModelThought) {
      steps.push({ kind: EWorkStep.Thought, live: entry.streaming })
    }
  }
  return steps.reverse()
}

export function turnSummaryOf(args: {
  entries: readonly TranscriptEntry[]
  index: number
  cwd: string
}): WorkSegmentSummary {
  return workSummaryOf(stepsSinceBoundary(args))
}

export function turnSummariesOf(args: {
  entries: readonly TranscriptEntry[]
  cwd: string
}): ReadonlyMap<string, WorkSegmentSummary> {
  const summaries = new Map<string, WorkSegmentSummary>()
  args.entries.forEach((entry, index) => {
    if (entry.kind !== EEntryKind.TurnEnded) return
    summaries.set(entry.key, turnSummaryOf({ entries: args.entries, index, cwd: args.cwd }))
  })
  return summaries
}
