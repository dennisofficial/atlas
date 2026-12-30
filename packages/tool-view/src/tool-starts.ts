import type { CallId, Event } from '@dltech/atlas-core'

import { runsInParallel } from './parallel-tools'

export type CallStarts = {
  startedAt: ReadonlyMap<CallId, string>
  waiting: ReadonlySet<CallId>
}

export const NO_STARTS: CallStarts = { startedAt: new Map(), waiting: new Set() }

type OpenCall = { runsAlone: boolean; underway: boolean }

function heldBack(open: ReadonlyMap<CallId, OpenCall>): ReadonlySet<CallId> {
  const waiting = new Set<CallId>()
  let earlierUnderway = false
  let earlierRunsAlone = false
  for (const [callId, call] of open) {
    const blocked = earlierUnderway && (earlierRunsAlone || call.runsAlone)
    if (blocked && !call.underway) waiting.add(callId)
    earlierUnderway = earlierUnderway || call.underway
    earlierRunsAlone = earlierRunsAlone || call.runsAlone
  }
  return waiting
}

/**
 * The host runs neighbouring parallel-safe calls of a step together and every other call alone, in
 * order. An open call waits when one before it is underway and either of them, or a call between
 * them, runs alone. A pending approval holds every later call.
 */
export function callStartsOf(events: readonly Event[]): CallStarts {
  const startedAt = new Map<CallId, string>()
  const open = new Map<CallId, OpenCall>()

  for (const event of events) {
    switch (event.type) {
      case 'tool-called':
        open.set(event.callId, { runsAlone: !runsInParallel(event.name), underway: false })
        break
      case 'tool-dispatched': {
        if (!startedAt.has(event.callId)) startedAt.set(event.callId, event.at)
        const call = open.get(event.callId)
        if (call !== undefined) open.set(event.callId, { ...call, underway: true })
        break
      }
      case 'approval-requested':
        if (open.has(event.callId)) open.set(event.callId, { runsAlone: true, underway: true })
        break
      case 'tool-result':
      case 'tool-denied':
        open.delete(event.callId)
        break
    }
  }

  return { startedAt, waiting: heldBack(open) }
}
