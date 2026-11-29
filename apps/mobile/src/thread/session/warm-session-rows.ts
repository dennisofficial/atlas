import { deviceSyncKv } from '../../storage/device-sync-kv'
import { WARM_DATABASE } from '../../storage/warm-cache'
import { sessionRowsRegistryOf } from './session-rows-registry'

const registry = sessionRowsRegistryOf({ kv: () => deviceSyncKv({ database: WARM_DATABASE }) })

export const warmSessionRowsOf = registry.of

export const resetWarmSessionRows = registry.reset
