import type { StreamSessionRow } from '@dltech/atlas-protocol'

import type { BacklogListener, FollowedSessionList } from './sessions-list'

export type SessionsFeed = { retain(): () => void }

export const createSessionsFeed = (args: {
  follow: () => FollowedSessionList
  write: (rows: readonly StreamSessionRow[]) => void
  onProjectsChanged?: (() => void) | undefined
  onBacklogChanged?: BacklogListener | undefined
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
    handleChange()
    return () => {
      unsubscribeProjects?.()
      unsubscribeBacklog?.()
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
