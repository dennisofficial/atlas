import { SESSION_LOG_META_STORE } from './indexed-db-connection'
import type { IdbDatabase } from './indexed-db-types'

const STORE_ID_KEY = 'store-id'

type StoreIdRow = { key: typeof STORE_ID_KEY; value: string }

const storedIdOf = (raw: unknown): string | undefined => {
  if (typeof raw !== 'object' || raw === null) return undefined
  const value: unknown = Reflect.get(raw, 'value')
  return typeof value === 'string' ? value : undefined
}

export const readOrCreateStoreId = (args: {
  db: IdbDatabase
  create: () => string
}): Promise<string> =>
  new Promise((resolve, reject) => {
    const tx = args.db.transaction(SESSION_LOG_META_STORE, 'readwrite')
    const store = tx.objectStore(SESSION_LOG_META_STORE)
    let id: string | undefined
    const request = store.get(STORE_ID_KEY)
    request.onsuccess = () => {
      id = storedIdOf(request.result)
      if (id !== undefined) return
      id = args.create()
      store.put({ key: STORE_ID_KEY, value: id } satisfies StoreIdRow)
    }
    tx.oncomplete = () => (id === undefined ? reject(new Error('no store id')) : resolve(id))
    tx.onerror = () => reject(tx.error)
    tx.onabort = () => reject(tx.error)
  })
