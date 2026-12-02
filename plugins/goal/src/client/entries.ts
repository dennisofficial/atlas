import type { Event, RecordEvent } from '@dltech/atlas-core'
import {
  EAuthor,
  EEntryKind,
  type SystemNoticeEntry,
  type TranscriptEntryFold,
} from '@dltech/atlas-client/transcript'

const CLEARED_CONTENT = 'The goal is no longer set.'

export const goalNoticeOf = (event: Event | RecordEvent): SystemNoticeEntry | null => {
  if (event.type === 'goal-shown') {
    return {
      kind: EEntryKind.SystemNotice,
      author: EAuthor.Model,
      key: event.id,
      text: 'goal',
      content: event.text,
    }
  }
  if (event.type === 'goal-completed') {
    return {
      kind: EEntryKind.SystemNotice,
      author: EAuthor.Model,
      key: event.id,
      text: 'goal completed',
      content: event.summary,
    }
  }
  if (event.type === 'goal-cleared') {
    return {
      kind: EEntryKind.SystemNotice,
      author: EAuthor.Model,
      key: event.id,
      text: 'goal cleared',
      content: CLEARED_CONTENT,
    }
  }
  return null
}

export const goalEntriesAt = (args: {
  events: readonly (Event | RecordEvent)[]
}): ReadonlyMap<string, SystemNoticeEntry> => {
  const entries = new Map<string, SystemNoticeEntry>()
  for (const event of args.events) {
    const notice = goalNoticeOf(event)
    if (notice !== null) entries.set(event.id, notice)
  }
  return entries
}

export const goalEntries: TranscriptEntryFold = (events) => goalEntriesAt({ events })
