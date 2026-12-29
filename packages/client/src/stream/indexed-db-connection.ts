import { SESSION_LOG_STRUCTURE_VERSION } from './session-log'
import type { IdbDatabase, IdbFactory } from './indexed-db-types'

export const SESSION_LOG_DB = 'atlas-stream'
export const SESSION_LOG_EVENTS_STORE = 'events'
export const SESSION_LOG_SNAPSHOTS_STORE = 'snapshots'
export const SESSION_LOG_META_STORE = 'meta'
export const SESSION_LOG_LEGACY_STORES = ['windows'] as const
export const SESSION_LOG_DB_VERSION = SESSION_LOG_STRUCTURE_VERSION * 10 + 1

type StorageManagerLike = { persist(): Promise<boolean> }

const isStorageManager = (value: unknown): value is StorageManagerLike =>
  typeof value === 'object' && value !== null && typeof Reflect.get(value, 'persist') === 'function'

let persistRequested = false

export const requestPersistentStorage = async (): Promise<void> => {
  if (persistRequested) return
  persistRequested = true
  const navigator: unknown = Reflect.get(globalThis, 'navigator')
  if (typeof navigator !== 'object' || navigator === null) return
  const storage: unknown = Reflect.get(navigator, 'storage')
  if (!isStorageManager(storage)) return
  await storage.persist().catch(() => undefined)
}

const recreateStores = (db: IdbDatabase): void => {
  for (const legacy of SESSION_LOG_LEGACY_STORES) {
    if (db.objectStoreNames.contains(legacy)) db.deleteObjectStore(legacy)
  }
  for (const store of [SESSION_LOG_EVENTS_STORE, SESSION_LOG_SNAPSHOTS_STORE]) {
    if (db.objectStoreNames.contains(store)) db.deleteObjectStore(store)
  }
  db.createObjectStore(SESSION_LOG_EVENTS_STORE, { keyPath: ['sessionId', 'seq'] })
  db.createObjectStore(SESSION_LOG_SNAPSHOTS_STORE, { keyPath: 'sessionId' })
  if (!db.objectStoreNames.contains(SESSION_LOG_META_STORE)) {
    db.createObjectStore(SESSION_LOG_META_STORE, { keyPath: 'key' })
  }
}

const openDatabase = (factory: IdbFactory): Promise<IdbDatabase> =>
  new Promise((resolve, reject) => {
    const request = factory.open(SESSION_LOG_DB, SESSION_LOG_DB_VERSION)
    let failed = false
    request.onupgradeneeded = () => recreateStores(request.result)
    request.onsuccess = () => {
      if (failed) request.result.close()
      else {
        void requestPersistentStorage()
        resolve(request.result)
      }
    }
    request.onerror = () => {
      failed = true
      reject(request.error)
    }
    request.onblocked = () => {
      failed = true
      reject(new Error('session log blocked'))
    }
  })

export const createSessionLogDatabase = (factory: IdbFactory): (() => Promise<IdbDatabase>) => {
  let held: Promise<IdbDatabase> | undefined
  return () => {
    if (held !== undefined) return held
    const pending = openDatabase(factory)
      .then((db) => {
        const invalidate = (): void => {
          if (held === pending) held = undefined
        }
        db.onclose = invalidate
        db.onversionchange = () => {
          invalidate()
          db.close()
        }
        return db
      })
      .catch((error: unknown) => {
        if (held === pending) held = undefined
        throw error
      })
    held = pending
    return pending
  }
}
