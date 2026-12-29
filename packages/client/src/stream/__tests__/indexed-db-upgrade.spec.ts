import { describe, expect, it } from 'bun:test'
import { IDBFactory, IDBKeyRange } from 'fake-indexeddb'

import {
  createIndexedDbSessionLog,
  SESSION_LOG_DB,
  SESSION_LOG_DB_VERSION,
  SESSION_LOG_EVENTS_STORE,
  SESSION_LOG_META_STORE,
  SESSION_LOG_SNAPSHOTS_STORE,
} from '../indexed-db-session-log'
import type { IdbFactory, IdbKeyRangeFactory } from '../indexed-db-types'

const factoryOnThePreviousVersion = async (): Promise<IDBFactory> => {
  const factory = new IDBFactory()
  await new Promise<void>((resolve, reject) => {
    const request = factory.open(SESSION_LOG_DB, SESSION_LOG_DB_VERSION - 1)
    request.onupgradeneeded = () => {
      const db = request.result
      db.createObjectStore(SESSION_LOG_EVENTS_STORE, { keyPath: ['sessionId', 'seq'] })
      db.createObjectStore(SESSION_LOG_SNAPSHOTS_STORE, { keyPath: 'sessionId' }).put({
        sessionId: 's1',
      })
      db.createObjectStore(SESSION_LOG_META_STORE, { keyPath: 'key' }).put({
        key: 'store-id',
        value: 'store-1',
      })
    }
    request.onsuccess = () => {
      request.result.close()
      resolve()
    }
    request.onerror = () => reject(request.error)
  })
  return factory
}

describe('an indexeddb session log on a new structure version', () => {
  it('empties the cached sessions and keeps the id of the device', async () => {
    const factory = await factoryOnThePreviousVersion()
    const log = createIndexedDbSessionLog({
      factory: factory as unknown as IdbFactory,
      keyRanges: IDBKeyRange as unknown as IdbKeyRangeFactory,
      createStoreId: () => 'store-2',
    })

    expect(await log.listSessions()).toEqual([])
    expect(await log.storeId?.()).toBe('store-1')
  })
})
