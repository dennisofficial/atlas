import {
  HELD_ENDING_RECORDED_KIND,
  heldEndingRecordedKeyOf,
  type InboxEntry,
  type RecordBody,
  type RunId,
  type ThreadId,
} from '@dltech/atlas-core'

import { drainEventEntry, type DraftRelease } from './notice-drain'
import type { SessionRecord } from './record/record-adapter'

const recordedFactOf = (inboxId: number): RecordBody => ({
  type: 'fact-recorded',
  key: heldEndingRecordedKeyOf(inboxId),
  kind: HELD_ENDING_RECORDED_KIND,
})

const alreadyRecorded = (args: { record: SessionRecord; inboxId: number }): boolean =>
  args.record.eventCache().bookkeeping().fact(heldEndingRecordedKeyOf(args.inboxId)).found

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
      appendDrafts: async (drafts) => {
        await args.record.append({
          threadId: args.threadId,
          runId: args.runId(),
          drafts: [...drafts, recordedFactOf(entry.inboxId)],
        })
      },
      release: args.release,
    })
    recorded = true
  }
  return recorded
}
