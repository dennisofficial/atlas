import type { RecordEvent } from '../../event'
import type { InboxEntry } from '../../inbox'
import { commandInputKind } from '../../input-events'

export const INBOX_KIND_REWIND = commandInputKind('rewind')

const toSeqOf = (entry: InboxEntry): number | undefined => {
  if (entry.kind !== INBOX_KIND_REWIND) return undefined
  try {
    const parsed: unknown = JSON.parse(entry.payload)
    if (typeof parsed !== 'object' || parsed === null) return undefined
    const toSeq = (parsed as { toSeq?: unknown }).toSeq
    return typeof toSeq === 'number' && Number.isInteger(toSeq) && toSeq >= 1 ? toSeq : undefined
  } catch {
    return undefined
  }
}

const appliedTargetsOf = (events: readonly RecordEvent[]): ReadonlySet<number> =>
  new Set(events.flatMap((event) => (event.type === 'history-rewound' ? [event.toSeq + 1] : [])))

export const supersededRewindIdsFrom = (args: {
  entries: readonly InboxEntry[]
  applied: ReadonlySet<number>
}): ReadonlySet<number> => {
  const rewinds = args.entries.filter((entry) => toSeqOf(entry) !== undefined)
  const latestByTarget = new Map<number, number>()
  for (const entry of rewinds) {
    const toSeq = toSeqOf(entry)
    if (toSeq === undefined) continue
    latestByTarget.set(toSeq, Math.max(latestByTarget.get(toSeq) ?? 0, entry.inboxId))
  }
  const dropped = new Set<number>()
  for (const entry of rewinds) {
    const toSeq = toSeqOf(entry)
    if (toSeq === undefined) continue
    if (latestByTarget.get(toSeq) !== entry.inboxId || args.applied.has(toSeq)) {
      dropped.add(entry.inboxId)
    }
  }
  return dropped
}

export const supersededRewindIdsOf = (args: {
  entries: readonly InboxEntry[]
  events: readonly RecordEvent[]
}): ReadonlySet<number> =>
  supersededRewindIdsFrom({ entries: args.entries, applied: appliedTargetsOf(args.events) })
