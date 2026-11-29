import { resetWarmSessionRows } from '../thread/session/warm-session-rows'
import { deviceSyncKv } from './device-sync-kv'
import { WARM_DATABASE } from './warm-cache'

export const clearWarmCaches = (): void => {
  resetWarmSessionRows()
  deviceSyncKv({ database: WARM_DATABASE }).clear()
}
