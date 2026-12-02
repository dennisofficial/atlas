import { useSyncExternalStore } from 'react'

import { deviceSyncKv } from '../../storage/device-sync-kv'
import { createSessionHeaderLayoutStore } from './session-header-layout'

const LABS_DATABASE = 'atlas-labs'

const sessionHeaderLayoutStore = createSessionHeaderLayoutStore({
  kv: deviceSyncKv({ database: LABS_DATABASE }),
})

export const useSessionHeaderLayout = () => ({
  layout: useSyncExternalStore(sessionHeaderLayoutStore.subscribe, sessionHeaderLayoutStore.get),
  setLayout: sessionHeaderLayoutStore.set,
})
