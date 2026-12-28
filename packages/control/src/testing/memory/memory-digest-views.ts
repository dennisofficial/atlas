import { openMcpTaskLinkOf, queuedSinceOfInbox } from '@dltech/atlas-core'

import type { DigestViewRows, MarkReadFacts, MarkReadViews } from '../../port'
import { lastTurnOf } from './memory-digests'
import { firstUnconsumedMessagesIn } from './memory-inbox'
import { readLeasesIn } from './memory-leases'
import type { State } from './memory-state'
import { readThreadsIn } from './memory-threads'
import { readSessionViewsIn, readTrackedPullRequestsIn } from './memory-views'

const openLinkSessionIdsOf = (params: {
  state: State
  sessionIds: readonly string[]
}): ReadonlySet<string> =>
  new Set(
    [...params.state.mcpTasks.values()].flatMap((row) =>
      row.endedAt === null &&
      params.sessionIds.includes(row.sessionId) &&
      openMcpTaskLinkOf({ ...row, answer: row.linkAnswer }) !== undefined
        ? [row.sessionId]
        : [],
    ),
  )

export const readDigestViewsIn = (params: {
  state: State
  presentHosts: ReadonlySet<number>
  sessionIds: readonly string[]
  threadIds: readonly string[]
}): DigestViewRows => {
  const { state, presentHosts, sessionIds, threadIds } = params
  const leases = readLeasesIn({ state, sessionIds })
  const queuedSince = new Map<string, string>()
  for (const entry of firstUnconsumedMessagesIn({ state, sessionIds })) {
    const since = queuedSinceOfInbox([entry])
    if (since !== null) queuedSince.set(entry.sessionId, since)
  }
  return {
    threads: readThreadsIn({ state, threadIds }),
    views: readSessionViewsIn({ state, sessionIds }),
    leases,
    liveSessionIds: new Set(
      leases.flatMap((lease) =>
        lease.holderHostId !== null && presentHosts.has(lease.holderHostId)
          ? [lease.sessionId]
          : [],
      ),
    ),
    openLinkSessionIds: openLinkSessionIdsOf({ state, sessionIds }),
    queuedSince,
    pullRequests: readTrackedPullRequestsIn({ state, sessionIds }),
  }
}

export const markReadFactsIn = (params: {
  state: State
  sessionId: string
}): MarkReadFacts | undefined => {
  const { state, sessionId } = params
  const row = state.sessions.get(sessionId)
  if (row === undefined || row.deletedAt !== null) return undefined
  return {
    mainThreadId: row.mainThreadId,
    readSeq: row.readSeq ?? null,
    lastTurnSeq: lastTurnOf({ state, threadId: row.mainThreadId })?.seq ?? null,
  }
}

export const readMarkReadViewsIn = (params: {
  state: State
  presentHosts: ReadonlySet<number>
  sessionId: string
}): MarkReadViews | undefined => {
  const { state, presentHosts, sessionId } = params
  const facts = markReadFactsIn({ state, sessionId })
  if (facts === undefined) return undefined
  const read = readDigestViewsIn({
    state,
    presentHosts,
    sessionIds: [sessionId],
    threadIds: [facts.mainThreadId],
  })
  return {
    facts,
    thread: read.threads[0],
    view: read.views[0],
    live: read.liveSessionIds.has(sessionId),
    openLink: read.openLinkSessionIds.has(sessionId),
    queuedSince: read.queuedSince.get(sessionId) ?? null,
  }
}
