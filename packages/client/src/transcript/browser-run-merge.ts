import { browserTabOf } from './browser-groups'
import { EEntryKind, toolsRanEntry, type TranscriptEntry } from './transcript-model'

export const coalesceBrowserRuns = (
  entries: readonly TranscriptEntry[],
): readonly TranscriptEntry[] => {
  const coalesced: TranscriptEntry[] = []
  for (const entry of entries) {
    const previous = coalesced.at(-1)
    if (entry.kind === EEntryKind.ToolsRan && previous?.kind === EEntryKind.ToolsRan) {
      const tab = browserTabOf(previous.run.calls.at(-1))
      if (tab !== undefined && tab === browserTabOf(entry.run.calls[0])) {
        coalesced[coalesced.length - 1] = toolsRanEntry({
          ...previous.run,
          calls: [...previous.run.calls, ...entry.run.calls],
        })
        continue
      }
    }
    coalesced.push(entry)
  }
  return coalesced.length === entries.length ? entries : coalesced
}
