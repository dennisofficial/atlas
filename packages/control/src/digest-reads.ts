import {
  ESessionStatus,
  initialSessionViewState,
  type PluginViewFold,
  type RecordEvent,
} from '@dltech/atlas-core'
import type { z } from 'zod'

import type { ControlDigestView, ControlTx } from './port'
import { digestStatusOf, pullRequestViewOf } from './session-digest-view'
import { usableState } from './session-view-ops'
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
  sessionId: string
  now: string
  eventSchema?: z.ZodType<RecordEvent> | undefined
  pluginViews?: readonly PluginViewFold[] | undefined
}): Promise<MarkReadSnapshot | undefined> => {
  const { tx, sessionId } = args
  const read = await tx.readMarkReadViews(sessionId)
  if (read === undefined) return undefined
  const { facts, thread } = read
  if (thread === undefined) {
    return { readSeq: facts.readSeq, lastTurnSeq: null, headSeq: 0, waiting: false }
  }
  const cached = usableState({
    view: read.view?.threadId === thread.threadId ? read.view : undefined,
    pluginViews: args.pluginViews,
  })
  const state =
    cached !== undefined && cached.at >= thread.headSeq
      ? cached
      : thread.headSeq === 0
        ? initialSessionViewState
        : await currentViewIn({
            tx,
            sessionId,
            threadId: facts.mainThreadId,
            eventSchema: args.eventSchema,
            pluginViews: args.pluginViews,
          })
  const status = digestStatusOf({
    state,
    live: read.live,
    openLink: read.openLink,
    queuedSince: read.queuedSince,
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
