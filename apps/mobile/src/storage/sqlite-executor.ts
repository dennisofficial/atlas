import type { SqliteExecutor } from '@dltech/atlas-client/stream'
import { openDatabaseAsync } from 'expo-sqlite'

export type ClosableSqliteExecutor = SqliteExecutor & { closeAsync(): Promise<void> }

export const openSqliteExecutor = async (database: string): Promise<ClosableSqliteExecutor> => {
  const db = await openDatabaseAsync(database)
  return {
    execAsync: (sql) => db.execAsync(sql).then(() => undefined),
    runAsync: async (sql, ...params) => {
      await db.runAsync(sql, [...params])
    },
    getAllAsync: (sql, ...params) => db.getAllAsync<unknown>(sql, [...params]),
    withTransactionAsync: (run) => db.withTransactionAsync(run),
    closeAsync: () => db.closeAsync(),
  }
}
