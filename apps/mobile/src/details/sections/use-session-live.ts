import { useEffect, useSyncExternalStore } from 'react'

import type { SessionLiveStore } from './session-live-store'

export const usePublishSessionLive = <T>(args: {
  store: SessionLiveStore<T>
  sessionId: string
  value: T
}): void => {
  const { store, sessionId, value } = args
  useEffect(() => {
    store.publish({ sessionId, value })
  }, [store, sessionId, value])
  useEffect(() => () => store.clear(sessionId), [store, sessionId])
}

export const useSessionLive = <T>(args: {
  store: SessionLiveStore<T>
  sessionId: string
}): T | undefined => {
  const { store, sessionId } = args
  return useSyncExternalStore(store.subscribe, () => store.valueOf(sessionId))
}
