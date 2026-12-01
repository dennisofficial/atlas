import { useMemo } from 'react'

import type { ShellRowView } from './background-model'
import { createSessionLiveStore } from './session-live-store'
import { usePublishSessionLive, useSessionLive } from './use-session-live'

const liveShellsStore = createSessionLiveStore<Readonly<Record<string, ShellRowView>>>()

export const usePublishLiveShells = (args: {
  sessionId: string
  views: readonly ShellRowView[]
}): void => {
  const { sessionId, views } = args
  const value = useMemo(
    () => Object.fromEntries(views.map((view) => [view.shellId, view])),
    [views],
  )
  usePublishSessionLive({ store: liveShellsStore, sessionId, value })
}

export const useLiveShell = (args: {
  sessionId: string
  shellId: string
}): ShellRowView | undefined => {
  const shells = useSessionLive({ store: liveShellsStore, sessionId: args.sessionId })
  return shells?.[args.shellId]
}
