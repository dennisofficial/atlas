import { pricedView, type ChangeFeed } from '@dltech/atlas-control'

import { FollowSession } from './follow-session'
import type {
  FollowDeps,
  FollowTarget,
  ProjectsChangedWatch,
  SessionComputeReader,
  SubscriptionIndex,
} from './follow-types'
import type { LiveSource } from './live-source'
import { LiveOverlay } from './overlay/live-overlay'
import { createPromptMarksReader } from './prompt-cache'
import { SessionsListIndex } from './sessions-list'
import { SessionViews } from './session-views'
import { sharedReads } from './shared-reads'
import type { SubscriptionPort } from './subscription-port'

export type FollowSubscriptions = SubscriptionPort & { close(): Promise<void> }

export const createFollowSubscriptions = (
  args: FollowDeps & {
    feed: ChangeFeed
    live?: LiveSource | undefined
    projects?: ProjectsChangedWatch | undefined
    compute?: SessionComputeReader | undefined
  },
): FollowSubscriptions => {
  const { timers, log } = args
  const plane = sharedReads(args.plane)
  const promptMarks = createPromptMarksReader({ plane })
  const overlay =
    args.live === undefined
      ? undefined
      : new LiveOverlay({
          source: args.live,
          timers,
          log,
          onFrameWhileDead: (sessionId) => sessionViews.recheck(sessionId),
        })
  const sessionViews: SessionViews = new SessionViews({
    read: async ({ sessionId, threadId }) => {
      const read = await plane.readSessionView({ sessionId, threadId })
      const view =
        args.compute === undefined
          ? pricedView(read)
          : pricedView({ ...read, compute: await args.compute({ sessionId }) })
      const prompts = await promptMarks.of({ sessionId, threadId, throughSeq: read.at })
      return { at: read.at, view, prompts }
    },
    timers,
    log,
    onLiveness: (liveness) => overlay?.liveness(liveness),
    onEmpty: (sessionId) => {
      promptMarks.forget(sessionId)
    },
  })
  const sessions = new SessionsListIndex({
    plane,
    timers,
    log,
    ...(args.analytics === undefined ? {} : { analytics: args.analytics }),
  })
  const bySession = new Map<string, Set<FollowTarget>>()
  const index: SubscriptionIndex = {
    add: (subscription) => {
      const set = bySession.get(subscription.sessionId) ?? new Set()
      set.add(subscription)
      bySession.set(subscription.sessionId, set)
      if (subscription.isMainThread) sessionViews.add(subscription)
      overlay?.add(subscription)
    },
    remove: (subscription) => {
      const set = bySession.get(subscription.sessionId)
      set?.delete(subscription)
      if (set?.size === 0) bySession.delete(subscription.sessionId)
      if (subscription.isMainThread) sessionViews.remove(subscription)
      overlay?.remove(subscription)
    },
    resnap: (subscription) => overlay?.resnap(subscription),
    drained: (subscription) => overlay?.drained(subscription),
  }
  const offChange = args.feed.onChange((change) => {
    for (const target of [...(bySession.get(change.sessionId) ?? [])]) target.handleChange(change)
    sessionViews.handleChange(change)
    sessions.handleChange(change)
  })
  const offGap = args.feed.onGap(() => {
    for (const targets of [...bySession.values()]) {
      for (const target of [...targets]) target.markDirty()
    }
    sessionViews.refreshAll()
    sessions.handleGap()
  })
  const offProjectsChanged = args.projects?.onProjectsChanged((userId) => {
    sessions.handleProjectsChanged(userId)
  })
  const offBacklogChanged = args.projects?.onBacklogChanged((change) => {
    sessions.handleBacklogChanged(change)
  })
  const offRoutinesChanged = args.projects?.onRoutinesChanged((change) => {
    sessions.handleRoutinesChanged(change)
  })
  const deps: FollowDeps = {
    plane,
    timers,
    log,
    ...(args.analytics === undefined ? {} : { analytics: args.analytics }),
    ...(args.recordSurface === undefined ? {} : { recordSurface: args.recordSurface }),
    viewHead: (head) => sessionViews.handleHead(head),
  }
  return {
    open: (connection) => new FollowSession({ connection, deps, index, sessions }),
    close: async () => {
      offChange()
      offGap()
      offProjectsChanged?.()
      offBacklogChanged?.()
      offRoutinesChanged?.()
      sessions.close()
      overlay?.close()
      await sessionViews.close()
    },
  }
}
