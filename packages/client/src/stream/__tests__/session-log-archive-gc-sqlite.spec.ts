import { describe } from 'bun:test'
import { createSqliteSessionLog } from '../sqlite-session-log'
import { archiveGcContract } from './archive-gc-contract'
import { executorOf } from './sqlite-test-executor'

describe('SQLite archive collection', () => {
  archiveGcContract(() => {
    const db = executorOf()
    return async () => {
      const log = createSqliteSessionLog({ db, createStoreId: () => crypto.randomUUID() })
      await log.prepare()
      return log
    }
  })
})
