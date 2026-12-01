import { createSessionLiveStore } from './session-live-store'
import { usePublishSessionLive, useSessionLive } from './use-session-live'

const contextRefreshKeyStore = createSessionLiveStore<string>()

export const usePublishContextRefreshKey = (args: {
  sessionId: string
  refreshKey: string
}): void => {
  usePublishSessionLive({
    store: contextRefreshKeyStore,
    sessionId: args.sessionId,
    value: args.refreshKey,
  })
}

export const useContextRefreshKey = (sessionId: string): string =>
  useSessionLive({ store: contextRefreshKeyStore, sessionId }) ?? ''
