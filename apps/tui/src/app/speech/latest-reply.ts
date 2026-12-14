import type { TranscriptEntry } from '@dltech/atlas-client/transcript'
import { EEntryKind } from '@dltech/atlas-client/transcript'

export type ReadableReply = { messageId: string; markdown: string }

export function latestFinishedReplyOf(entries: readonly TranscriptEntry[]): ReadableReply | null {
  for (let index = entries.length - 1; index >= 0; index -= 1) {
    const entry = entries[index]
    if (entry === undefined || entry.kind !== EEntryKind.ModelSaid) continue
    if (entry.streaming || entry.text.trim() === '') continue
    return { messageId: entry.key, markdown: entry.text }
  }
  return null
}
