import { memoryBackedKv, type SyncKv } from './sync-kv'

const storages = new Map<string, SyncKv>()

const quietly = <T>(run: () => T, fallback: T): T => {
  try {
    return run()
  } catch {
    return fallback
  }
}

export const deviceSyncKv = ({ database }: { database: string }): SyncKv => {
  const existing = storages.get(database)
  if (existing !== undefined) return existing
  const prefix = `${database}:`
  const kv = memoryBackedKv({
    get: (key) => quietly(() => window.localStorage.getItem(prefix + key), null),
    set: ({ key, value }) =>
      quietly(() => window.localStorage.setItem(prefix + key, value), undefined),
    clear: () =>
      quietly(() => {
        const owned = Object.keys(window.localStorage).filter((key) => key.startsWith(prefix))
        for (const key of owned) window.localStorage.removeItem(key)
      }, undefined),
  })
  storages.set(database, kv)
  return kv
}
