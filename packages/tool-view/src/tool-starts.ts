import type { CallId, Event } from '@dltech/atlas-core'

export type CallStarts = {
  startedAt: ReadonlyMap<CallId, string>
  waiting: ReadonlySet<CallId>
}

export const NO_STARTS: CallStarts = { startedAt: new Map(), waiting: new Set() }

function heldBack(open: ReadonlyMap<CallId, { holdsTheRest: boolean }>): ReadonlySet<CallId> {
  const waiting = new Set<CallId>()
  let held = false
  for (const [callId, call] of open) {
    if (held && !call.holdsTheRest) waiting.add(callId)
    held = held || call.holdsTheRest
  }
  return waiting
}

/** The host runs a step's calls in order, so an open call that started holds each later one. */
export function callStartsOf(events: readonly Event[]): CallStarts {
  const startedAt = new Map<CallId, string>()
  const open = new Map<CallId, { holdsTheRest: boolean }>()

  for (const event of events) {
    switch (event.type) {
      case 'tool-called':
        open.set(event.callId, { holdsTheRest: false })
        break
      case 'tool-dispatched':
        if (!startedAt.has(event.callId)) startedAt.set(event.callId, event.at)
        if (open.has(event.callId)) open.set(event.callId, { holdsTheRest: true })
        break
      case 'approval-requested':
        if (open.has(event.callId)) open.set(event.callId, { holdsTheRest: true })
        break
      case 'tool-result':
      case 'tool-denied':
        open.delete(event.callId)
        break
    }
  }

  return { startedAt, waiting: heldBack(open) }
}
