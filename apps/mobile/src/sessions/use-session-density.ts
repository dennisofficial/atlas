import { useSyncExternalStore } from 'react'

import { deviceSyncKv } from '../storage/device-sync-kv'
import { createSessionDensityStore } from './session-density'

const SIDEBAR_DATABASE = 'atlas-sidebar'

const sessionDensityStore = createSessionDensityStore({
  kv: deviceSyncKv({ database: SIDEBAR_DATABASE }),
})

export const useSessionDensity = () => ({
  density: useSyncExternalStore(sessionDensityStore.subscribe, sessionDensityStore.get),
  setDensity: sessionDensityStore.set,
})
