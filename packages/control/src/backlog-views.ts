import { type BacklogEntry, type BacklogItem, backlogRefusalText } from '@dltech/atlas-core'
import { refusalHolderOf } from '@dltech/atlas-core'
import type {
  BacklogEntryView,
  BacklogItemSummary,
  BacklogItemView,
  BacklogOutcome,
  BacklogSessionLink,
} from '@dltech/atlas-protocol'

import type { BacklogNames } from './backlog-port'
import type { BacklogWrite } from './backlog-tx-helpers'
import type { ControlTx } from './port'

const present = (ids: readonly (string | null)[]): string[] => [
  ...new Set(ids.filter((id) => id !== null)),
]

const sessionIdsOf = (item: BacklogItem): readonly (string | null)[] => [
  item.sessionId,
  item.lastSessionId,
  item.foundBySessionId,
  item.decision?.askedBy ?? null,
]

export const backlogNamesIn = (args: {
  tx: ControlTx
  items: readonly BacklogItem[]
  entries?: readonly BacklogEntry[] | undefined
}): Promise<BacklogNames> =>
  args.tx.readBacklogNames({
    sessionIds: present([
      ...args.items.flatMap(sessionIdsOf),
      ...(args.entries ?? []).map((entry) => entry.sessionId),
    ]),
    routineIds: present(args.items.map((item) => item.routineId)),
  })

const titleIn = (names: BacklogNames, sessionId: string | null): string | null =>
  sessionId === null ? null : (names.sessions.get(sessionId) ?? null)

const linkIn = (names: BacklogNames, sessionId: string | null): BacklogSessionLink | null => {
  if (sessionId === null || !names.sessions.has(sessionId)) return null
  return { sessionId, title: titleIn(names, sessionId) }
}

const namedIn = (names: BacklogNames, item: BacklogItem | Omit<BacklogItem, 'problem'>) => ({
  holderTitle: titleIn(names, item.sessionId),
  routineName: item.routineId === null ? null : (names.routines.get(item.routineId) ?? null),
  sessions: {
    found: linkIn(names, item.foundBySessionId),
    asked: linkIn(names, item.decision?.askedBy ?? null),
    worked: linkIn(names, item.sessionId ?? item.lastSessionId),
  },
})

export const backlogItemViewOf = (args: {
  names: BacklogNames
  item: BacklogItem
}): BacklogItemView => ({ ...args.item, ...namedIn(args.names, args.item) })

export const backlogSummaryOf = (args: {
  names: BacklogNames
  item: BacklogItem
}): BacklogItemSummary => {
  const {
    problem: _problem,
    evidence: _evidence,
    report: _report,
    ...view
  } = backlogItemViewOf(args)
  return view
}

export const backlogEntryViewOf = (args: {
  names: BacklogNames
  entry: BacklogEntry
}): BacklogEntryView => ({
  ...args.entry,
  sessionTitle: titleIn(args.names, args.entry.sessionId),
})

export const backlogOutcomeIn = async (args: {
  tx: ControlTx
  write: BacklogWrite
}): Promise<BacklogOutcome> => {
  const { tx, write } = args
  const names = await backlogNamesIn({ tx, items: [write.item] })
  const item = backlogItemViewOf({ names, item: write.item })
  if (write.ok) return { ok: true, item }
  const { refusal } = write
  const sessionId = refusalHolderOf({ refusal, item })
  const title = sessionId === null ? null : ((await tx.readSession({ sessionId }))?.title ?? null)
  return {
    ok: false,
    refusal: refusal.kind,
    message: backlogRefusalText({ refusal, item, holderTitle: title }),
    holder: sessionId === null ? null : { sessionId, title },
    item,
  }
}
