import type { ChangeFeed } from '@dltech/atlas-control'
import type { LogPort } from '@dltech/atlas-observability'
import {
  backlogChangedOfPayload,
  PG_BACKLOG_CHANGED_CHANNEL,
  PG_CHANGE_CHANNEL,
  PG_PROJECTS_CHANGED_CHANNEL,
  projectsChangedOfPayload,
  sessionChangeSchema,
  type BacklogChanged,
  PG_ROUTINES_CHANGED_CHANNEL,
  routinesChangedOfPayload,
  type RoutinesChanged,
  type SessionChange,
} from '@dltech/atlas-protocol'

import { startPgListener, type PgListenerClient } from './pg-listener'

export type PgChangeFeed = ChangeFeed & {
  onProjectsChanged(listener: (userId: string) => void): () => void
  onBacklogChanged(listener: (change: BacklogChanged) => void): () => void
  onRoutinesChanged(listener: (change: RoutinesChanged) => void): () => void
  close(): Promise<void>
}

export const startPgChangeFeed = (args: {
  url: string
  applicationName?: string | undefined
  createClient?: (() => PgListenerClient) | undefined
  log?: LogPort | undefined
}): PgChangeFeed => {
  const changeListeners = new Set<(change: SessionChange) => void>()
  const projectsListeners = new Set<(userId: string) => void>()
  const backlogListeners = new Set<(change: BacklogChanged) => void>()
  const routinesListeners = new Set<(change: RoutinesChanged) => void>()
  const gapListeners = new Set<() => void>()
  const listener = startPgListener({
    url: args.url,
    channels: [
      PG_CHANGE_CHANNEL,
      PG_PROJECTS_CHANGED_CHANNEL,
      PG_BACKLOG_CHANGED_CHANNEL,
      PG_ROUTINES_CHANGED_CHANNEL,
    ],
    applicationName: args.applicationName ?? 'atlas-change-feed',
    createClient: args.createClient,
    log: args.log,
    source: 'bus.pg-change-feed',
  })

  listener.on(PG_CHANGE_CHANNEL, (payload) => {
    const change = parseChange(payload)
    if (change === undefined) {
      args.log?.warn({ source: 'bus.pg-change-feed', message: 'dropped malformed change payload' })
      return
    }
    for (const changeListener of [...changeListeners]) changeListener(change)
  })
  listener.on(PG_PROJECTS_CHANGED_CHANNEL, (payload) => {
    const change = projectsChangedOfPayload(payload)
    if (change === undefined) {
      args.log?.warn({
        source: 'bus.pg-change-feed',
        message: 'dropped malformed projects changed payload',
      })
      return
    }
    for (const projectsListener of [...projectsListeners]) projectsListener(change.userId)
  })
  listener.on(PG_BACKLOG_CHANGED_CHANNEL, (payload) => {
    const change = backlogChangedOfPayload(payload)
    if (change === undefined) {
      args.log?.warn({
        source: 'bus.pg-change-feed',
        message: 'dropped malformed backlog changed payload',
      })
      return
    }
    for (const backlogListener of [...backlogListeners]) backlogListener(change)
  })
  listener.on(PG_ROUTINES_CHANGED_CHANNEL, (payload) => {
    const change = routinesChangedOfPayload(payload)
    if (change === undefined) {
      args.log?.warn({
        source: 'bus.pg-change-feed',
        message: 'dropped malformed routines changed payload',
      })
      return
    }
    for (const routinesListener of [...routinesListeners]) routinesListener(change)
  })
  listener.onReconnect(() => {
    for (const gapListener of [...gapListeners]) gapListener()
  })

  return {
    onChange(changeListener) {
      changeListeners.add(changeListener)
      return () => {
        changeListeners.delete(changeListener)
      }
    },

    onProjectsChanged(projectsListener) {
      projectsListeners.add(projectsListener)
      return () => {
        projectsListeners.delete(projectsListener)
      }
    },

    onBacklogChanged(backlogListener) {
      backlogListeners.add(backlogListener)
      return () => {
        backlogListeners.delete(backlogListener)
      }
    },

    onRoutinesChanged(routinesListener) {
      routinesListeners.add(routinesListener)
      return () => {
        routinesListeners.delete(routinesListener)
      }
    },

    onGap(gapListener) {
      gapListeners.add(gapListener)
      return () => {
        gapListeners.delete(gapListener)
      }
    },

    close: () => listener.close(),
  }
}

const parseChange = (payload: string): SessionChange | undefined => {
  try {
    const parsed = sessionChangeSchema.safeParse(JSON.parse(payload))
    return parsed.success ? parsed.data : undefined
  } catch {
    return undefined
  }
}
