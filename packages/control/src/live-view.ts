import {
  messageAfterFailureOf,
  sessionViewOf,
  setupRunningOf,
  type Lease,
  type RecordEvent,
  type SessionViewState,
  type SessionViewValue,
} from '@dltech/atlas-core'

import type { z } from 'zod'

import type { LeaseOps } from './lease-ops'
import type { ControlTx } from './port'

export const messageAfterFailureIn = (args: { state: SessionViewState }): boolean =>
  messageAfterFailureOf(args.state.failure)

export type LiveView = {
  value: SessionViewValue
  lease: Lease
  live: boolean
  setupRunning: boolean
}

export const liveViewIn = async (args: {
  tx: ControlTx
  leases: LeaseOps
  sessionId: string
  threadId: string
  state: SessionViewState
  now: string
  queuedSince?: string | null | undefined
  eventSchema?: z.ZodType<RecordEvent> | undefined
}): Promise<LiveView> => {
  const { tx, sessionId, state } = args
  const { lease, live } = await args.leases.currentLeaseIn({ tx, sessionId })
  const value = sessionViewOf({
    state,
    live,
    queuedSince: args.queuedSince ?? null,
    messageAfterFailure: messageAfterFailureIn({ state }),
    now: args.now,
  })
  return {
    value,
    lease,
    live,
    setupRunning: setupRunningOf({ run: state.facts.setupRun, now: args.now }),
  }
}
