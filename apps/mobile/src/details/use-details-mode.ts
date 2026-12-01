import { Platform } from 'react-native'
import { useSyncExternalStore } from 'react'

import { deviceSyncKv } from '../storage/device-sync-kv'
import { createDetailsModeStore, EDetailsNavigation } from './details-mode'

const LABS_DATABASE = 'atlas-labs'

const detailsModeStore = createDetailsModeStore({ kv: deviceSyncKv({ database: LABS_DATABASE }) })

export const setDetailsNavigation = (mode: EDetailsNavigation): void => detailsModeStore.set(mode)

export const useStoredDetailsNavigation = (): EDetailsNavigation =>
  useSyncExternalStore(detailsModeStore.subscribe, detailsModeStore.get)

export const useDetailsNavigationMode = (): EDetailsNavigation => {
  const stored = useStoredDetailsNavigation()
  return Platform.OS === 'ios' ? stored : EDetailsNavigation.InCard
}
