import { Database } from 'bun:sqlite'
import type { SqliteExecutor } from '../sqlite-executor'

export const executorOf = (): SqliteExecutor => {
  const db = new Database(':memory:')
  return {
    execAsync: async (sql) => {
      db.exec(sql)
    },
    runAsync: async (sql, ...params) => {
      db.query(sql).run(...params)
    },
    getAllAsync: async (sql, ...params) => db.query(sql).all(...params),
    withTransactionAsync: async (run) => {
      db.exec('BEGIN')
      try {
        await run()
        db.exec('COMMIT')
      } catch (error) {
        db.exec('ROLLBACK')
        throw error
      }
    },
  }
}
