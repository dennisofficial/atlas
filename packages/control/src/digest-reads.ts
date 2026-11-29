import {
  ESessionStatus,
  queuedSinceOfInbox,
  type PluginViewFold,
  type RecordEvent,
} from '@dltech/atlas-core'
import type { z } from 'zod'

import type { LeaseOps } from './lease-ops'
import type { ControlDigestView, ControlTx } from './port'
import { digestStatusOf, pullRequestViewOf } from './session-digest-view'
import { currentViewIn } from './session-view-read'

export type MarkReadSnapshot = {
  readSeq: number | null
  lastTurnSeq: number | null
  headSeq: number
  waiting: boolean
}

const WAITING = new Set<string>([
  ESessionStatus.WaitingForOperator,
  ESessionStatus.WaitingForCredentials,
])

export const markReadSnapshotIn = async (args: {
  tx: ControlTx
  leases: LeaseOps
  sessionId: string
  now: string
  eventSchema?: z.ZodType<RecordEvent> | undefined
  pluginViews?: readonly PluginViewFold[] | undefined
}): Promise<MarkReadSnapshot | undefined> => {
  const { tx, sessionId } = args
  const facts = await tx.readMarkReadFacts(sessionId)
  if (facts === undefined) return undefined
  const thread = await tx.readThread(facts.mainThreadId)
  if (thread === undefined) {
    return { readSeq: facts.readSeq, lastTurnSeq: null, headSeq: 0, waiting: false }
  }
  const state = await currentViewIn({
    tx,
    sessionId,
    threadId: facts.mainThreadId,
    eventSchema: args.eventSchema,
    pluginViews: args.pluginViews,
  })
  const { live } = await args.leases.currentLeaseIn({ tx, sessionId })
  const [queued] = await tx.firstUnconsumedMessages({ sessionIds: [sessionId] })
  const status = digestStatusOf({
    state,
    live,
    queuedSince: queued === undefined ? null : queuedSinceOfInbox([queued]),
    now: args.now,
  })
  return {
    readSeq: facts.readSeq,
    lastTurnSeq: facts.lastTurnSeq,
    headSeq: thread.headSeq,
    waiting: WAITING.has(status.state),
  }
}

export const digestPullRequestIn = async (args: {
  tx: ControlTx
  sessionId: string
}): Promise<ControlDigestView['pullRequest']> => {
  const [first] = await args.tx.readTrackedPullRequests([args.sessionId])
  return pullRequestViewOf(first)
}
