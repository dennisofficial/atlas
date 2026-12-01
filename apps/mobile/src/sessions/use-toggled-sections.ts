import { useSyncExternalStore } from 'react'

import { deviceSyncKv } from '../storage/device-sync-kv'
import { createToggledSectionsStore } from './toggled-sections'

const SIDEBAR_DATABASE = 'atlas-sidebar'

const toggledSectionsStore = createToggledSectionsStore({
  kv: deviceSyncKv({ database: SIDEBAR_DATABASE }),
})

export const useToggledSections = () => ({
  toggled: useSyncExternalStore(toggledSectionsStore.subscribe, toggledSectionsStore.get),
  toggle: toggledSectionsStore.toggle,
})
