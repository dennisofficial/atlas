import { describe } from 'bun:test'
import { IDBFactory, IDBKeyRange } from 'fake-indexeddb'

import { createIndexedDbSessionLog } from '../indexed-db-session-log'
import type { IdbFactory, IdbKeyRangeFactory } from '../indexed-db-types'
import { archiveGcContract } from './archive-gc-contract'

describe('IndexedDB archive collection', () => {
  archiveGcContract(() => {
    const factory = new IDBFactory() as unknown as IdbFactory
    return async () =>
      createIndexedDbSessionLog({
        factory,
        keyRanges: IDBKeyRange as unknown as IdbKeyRangeFactory,
      })
  })
})
