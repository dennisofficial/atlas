import {
  EEntryKind,
  toolsRanEntry,
  type TranscriptEntry,
  type TurnFoldSpan,
} from '@dltech/atlas-client/transcript'

import { ESpawnDisplayKind } from './spawn-entries'
import {
  absorbedReportOf,
  entryOfRow,
  hasAttachments,
  isCardRow,
  isPartEntry,
  isReportEntry,
  partOfRow,
  type Row,
} from './background-fold-shared'

const keptCallsByPart = (keptCalls: TurnFoldSpan['keptCalls']): ReadonlyMap<number, number[]> => {
  const byPart = new Map<number, number[]>()
  for (const kept of keptCalls) {
    byPart.set(kept.part, [...(byPart.get(kept.part) ?? []), kept.call])
  }
  return byPart
}

const keptRowOf = (
  entry: Extract<TranscriptEntry, { kind: EEntryKind.ToolsRan }>,
  part: number,
  calls: readonly number[],
): Row => {
  const kept = calls.flatMap((index) => entry.run.calls[index] ?? [])
  const first = kept[0]
  if (first === undefined) {
    return { kind: ESpawnDisplayKind.Entry, key: entry.key, entry }
  }
  const key = `kept:${part}:${entry.key}`
  return {
    kind: ESpawnDisplayKind.Entry,
    key,
    entry: toolsRanEntry({ key, openedBy: entry.run.openedBy, calls: kept }),
  }
}

export const visibleBackgroundBodyOf = (args: {
  rows: readonly Row[]
  span: TurnFoldSpan
  agentIds: ReadonlySet<string>
}): Row[] => {
  const shown = new Set(args.span.shownWhenFolded)
  const kept = keptCallsByPart(args.span.keptCalls)
  let lastPart: Row | undefined
  for (const row of args.rows) {
    if (partOfRow(row) !== undefined) lastPart = row
  }
  const rows: Row[] = []
  let part = -1
  args.rows.forEach((row) => {
    const entry = entryOfRow(row)
    if (isCardRow(row)) return
    if (entry !== undefined && isReportEntry(entry)) {
      if (!absorbedReportOf({ row, agentIds: args.agentIds })) rows.push(row)
      return
    }
    if (entry === undefined || !isPartEntry(entry)) {
      rows.push(row)
      return
    }
    part += 1
    if (shown.has(part) || (args.span.endsOnStoppedWork && row === lastPart)) {
      rows.push(row)
      return
    }
    if (hasAttachments(entry)) {
      rows.push(row)
      return
    }
    if (entry.kind !== EEntryKind.ToolsRan) return
    const calls = kept.get(part) ?? []
    if (calls.length === 0) return
    rows.push(keptRowOf(entry, part, calls))
  })
  return rows
}
