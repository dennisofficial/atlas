import { SQLiteStorage } from 'expo-sqlite/kv-store'

import { memoryBackedKv, type SyncKv } from './sync-kv'

const storages = new Map<string, SyncKv>()

export const deviceSyncKv = ({ database }: { database: string }): SyncKv => {
  const existing = storages.get(database)
  if (existing !== undefined) return existing
  const storage = new SQLiteStorage(database)
  const kv = memoryBackedKv({
    get: (key) => {
      try {
        return storage.getItemSync(key)
      } catch {
        return null
      }
    },
    set: ({ key, value }) => {
      void storage.setItemAsync(key, value).catch(() => undefined)
    },
    clear: () => {
      try {
        storage.clearSync()
      } catch {}
    },
  })
  storages.set(database, kv)
  return kv
}
