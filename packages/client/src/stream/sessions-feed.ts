import type { StreamSessionRow } from '@dltech/atlas-protocol'

import type { BacklogListener, FollowedSessionList, RoutinesListener } from './sessions-list'

export type SessionsFeed = { retain(): () => void }

export const createSessionsFeed = (args: {
  follow: () => FollowedSessionList
  write: (rows: readonly StreamSessionRow[]) => void
  onProjectsChanged?: (() => void) | undefined
  onBacklogChanged?: BacklogListener | undefined
  onRoutinesChanged?: RoutinesListener | undefined
}): SessionsFeed => {
  let holders = 0
  let stop: (() => void) | undefined

  const open = (): (() => void) => {
    const list = args.follow()
    const handleChange = (): void => {
      const rows = list.getSnapshot()
      if (rows !== undefined) args.write(rows)
    }
    const unsubscribe = list.subscribe(handleChange)
    const unsubscribeProjects = list.subscribeProjectsChanged?.(() => args.onProjectsChanged?.())
    const unsubscribeBacklog = list.subscribeBacklogChanged?.((projectId) =>
      args.onBacklogChanged?.(projectId),
    )
    const unsubscribeRoutines = list.subscribeRoutinesChanged?.((projectId) =>
      args.onRoutinesChanged?.(projectId),
    )
    handleChange()
    return () => {
      unsubscribeProjects?.()
      unsubscribeBacklog?.()
      unsubscribeRoutines?.()
      unsubscribe()
      list.close()
    }
  }

  return {
    retain: () => {
      holders += 1
      if (holders === 1) stop = open()
      let released = false
      return () => {
        if (released) return
        released = true
        holders -= 1
        if (holders > 0) return
        stop?.()
        stop = undefined
      }
    },
  }
}
