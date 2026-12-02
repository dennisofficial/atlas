import type { InboxEntry } from '../record/inbox'
import { INBOX_KIND_EVENT, inboxEventOf } from '../record/inbox-event'

const agentOf = (entry: InboxEntry): string | undefined => {
  if (entry.kind !== INBOX_KIND_EVENT) return undefined
  const read = inboxEventOf(entry.payload)
  if (!read.ok) return undefined
  return 'agentId' in read.event && typeof read.event.agentId === 'string'
    ? read.event.agentId
    : undefined
}

export const subagentIdsIn = (entries: readonly InboxEntry[]): readonly string[] => [
  ...new Set(
    entries.flatMap((entry) => {
      const agentId = agentOf(entry)
      return agentId === undefined ? [] : [agentId]
    }),
  ),
]

export function heldByRotationOf(args: {
  running: readonly string[]
  delivering: readonly string[]
}): ReadonlySet<string> {
  if (args.running.length === 0) return new Set(args.delivering)
  if (args.running.length > 1) return new Set()
  const last = args.running[0]
  return last === undefined ? new Set(args.delivering) : new Set([last])
}

export const inboxIdsOfAgents = (args: {
  entries: readonly InboxEntry[]
  agents: ReadonlySet<string>
}): ReadonlySet<number> =>
  new Set(
    args.entries.flatMap((entry) => {
      const agentId = agentOf(entry)
      return agentId !== undefined && args.agents.has(agentId) ? [entry.inboxId] : []
    }),
  )

export const heldByRotationIdsOf = (args: {
  entries: readonly InboxEntry[]
  running: readonly string[]
}): ReadonlySet<number> =>
  inboxIdsOfAgents({
    entries: args.entries,
    agents: heldByRotationOf({ running: args.running, delivering: subagentIdsIn(args.entries) }),
  })
