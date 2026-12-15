import {
  HELD_ENDING_RECORDED_KIND,
  heldEndingRecordedKeyOf,
  holdsEnding,
  type InboxEntry,
  type RecordBody,
  type RunId,
  type ThreadId,
} from '@dltech/atlas-core'

import { drainEventEntry, type DraftRelease } from './notice-drain'
import type { AppendBody, SessionRecord } from './record/record-adapter'
import { loggedNoticesOf } from './staged-log'

const recordedFactOf = (inboxId: number): RecordBody => ({
  type: 'fact-recorded',
  key: heldEndingRecordedKeyOf(inboxId),
  kind: HELD_ENDING_RECORDED_KIND,
})

const alreadyRecorded = (args: { record: SessionRecord; inboxId: number }): boolean =>
  args.record.eventCache().bookkeeping().fact(heldEndingRecordedKeyOf(args.inboxId)).found

const appendWithFact = async (args: {
  record: SessionRecord
  threadId: ThreadId
  runId: () => RunId
  inboxId: number
  drafts: readonly AppendBody[]
}): Promise<void> => {
  await args.record.append({
    threadId: args.threadId,
    runId: args.runId(),
    drafts: [...args.drafts, recordedFactOf(args.inboxId)],
  })
}

export const recordHeldEndings = async (args: {
  entries: readonly InboxEntry[]
  ids: ReadonlySet<number>
  record: SessionRecord
  threadId: ThreadId
  runId: () => RunId
  release: DraftRelease
}): Promise<boolean> => {
  let recorded = false
  for (const entry of args.entries) {
    if (!args.ids.has(entry.inboxId)) continue
    if (alreadyRecorded({ record: args.record, inboxId: entry.inboxId })) continue
    await drainEventEntry({
      entry,
      appendDrafts: async (drafts) =>
        appendWithFact({
          record: args.record,
          threadId: args.threadId,
          runId: args.runId,
          inboxId: entry.inboxId,
          drafts,
        }),
      release: args.release,
    })
    recorded = true
  }
  const staged = new Set(args.entries.map((entry) => entry.inboxId))
  const pending = args.record.eventCache().hostState().pending
  for (const notice of loggedNoticesOf({ pending, staged })) {
    if (!args.ids.has(notice.inboxId)) continue
    if (!holdsEnding(notice.event)) continue
    if (alreadyRecorded({ record: args.record, inboxId: notice.inboxId })) continue
    await appendWithFact({
      record: args.record,
      threadId: args.threadId,
      runId: args.runId,
      inboxId: notice.inboxId,
      drafts: [args.release(notice.event), { type: 'input-consumed', inboxId: notice.inboxId }],
    })
    recorded = true
  }
  return recorded
}
