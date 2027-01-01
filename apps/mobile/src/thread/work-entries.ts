import {
  browserSegmentsOf,
  EEntryKind,
  type ModelThoughtEntry,
  type ToolCall,
  type ToolsRanEntry,
} from '@dltech/atlas-client/transcript'

import type { RowLedger } from './row-ledger'
import { ERowKind, type WorkItem } from './row-types'
import { type Building, latestStamp } from './work-rows'

const addItem = (args: { ledger: RowLedger; item: WorkItem }): Building => {
  const work = args.ledger.openWork()
  work.items.push(args.item)
  if (args.item.streaming) work.running = true
  return work
}

export function addThought(args: { ledger: RowLedger; entry: ModelThoughtEntry }): void {
  const { ledger, entry } = args
  if (entry.text.trim().length === 0) return
  addItem({
    ledger,
    item: {
      kind: EEntryKind.ModelThought,
      id: entry.key,
      text: entry.text,
      streaming: entry.streaming,
      stopped: entry.stopped === true,
    },
  })
}

export function addToolRun(args: {
  ledger: RowLedger
  entry: ToolsRanEntry
  working: boolean
  unclaimedOf: (calls: readonly ToolCall[]) => ToolCall[]
}): void {
  const { ledger, entry } = args
  const itemOf = (part: { id: string; run: ToolsRanEntry['run'] }): WorkItem => ({
    kind: EEntryKind.ToolsRan,
    ...part,
    streaming: entry.streaming,
  })
  if (entry.run.calls.length === 0) {
    addItem({ ledger, item: itemOf({ id: entry.key, run: entry.run }) })
    return
  }
  let segmentIndex = 0
  for (const segment of browserSegmentsOf(entry.run.calls, { active: args.working })) {
    if (segment.kind === 'browser') {
      ledger.add({
        kind: ERowKind.Browser,
        id: `browser:${segment.group.key}`,
        at: ledger.anchor(),
        group: segment.group,
        open: true,
      })
      continue
    }
    const calls = args.unclaimedOf(segment.calls)
    if (calls.length === 0) continue
    const id = segmentIndex === 0 ? entry.key : `${entry.key}#${segmentIndex}`
    const work = addItem({ ledger, item: itemOf({ id, run: { ...entry.run, calls } }) })
    work.startedAt ??= latestStamp(calls.map((call) => call.at))
    work.endedAt = latestStamp([work.endedAt, ...calls.map((call) => call.settledAt)])
    segmentIndex += 1
  }
}
