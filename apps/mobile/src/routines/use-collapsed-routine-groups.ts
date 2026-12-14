import { useSyncExternalStore } from 'react'

import { createToggledSectionsStore } from '../sessions/toggled-sections'
import { deviceSyncKv } from '../storage/device-sync-kv'

const ROUTINES_DATABASE = 'atlas-sidebar'
const COLLAPSED_ROUTINE_GROUPS_KEY = 'collapsed-routine-groups'

const collapsedRoutineGroupsStore = createToggledSectionsStore({
  kv: deviceSyncKv({ database: ROUTINES_DATABASE }),
  key: COLLAPSED_ROUTINE_GROUPS_KEY,
})

export const useCollapsedRoutineGroups = () => ({
  collapsed: useSyncExternalStore(
    collapsedRoutineGroupsStore.subscribe,
    collapsedRoutineGroupsStore.get,
  ),
  toggle: collapsedRoutineGroupsStore.toggle,
})
