import type { RemoteEventStore } from './port'
import { ESqlDialect, sqlEventStore, type SqlRunner } from './sql'

/** The pool shape `postgresRuntime` takes: `query(text, values)` answering `{ rows }`. */
export type PostgresEventStorePool = {
  query(text: string, values?: unknown[]): Promise<{ rows: readonly unknown[] }>
}

export type PostgresEventStoreOptions = {
  db: PostgresEventStorePool
  /** A prefix for the three tables. Defaults to `atlas_sdk_stream_`. */
  tablePrefix?: string | undefined
  /** Create the tables on first use. Set `false` when a migration owns them. Defaults to `true`. */
  createTables?: boolean | undefined
}

/**
 * A SQL event store on Postgres, on the same pool as `postgresRuntime`. It creates its tables on
 * first use unless `createTables` is `false`.
 */
export const postgresEventStore = (options: PostgresEventStoreOptions): RemoteEventStore => {
  const query: SqlRunner = async (sql, params = []) => {
    const result = await options.db.query(sql, [...params])
    return result.rows as Readonly<Record<string, unknown>>[]
  }
  return sqlEventStore({
    query,
    dialect: ESqlDialect.Postgres,
    ...(options.tablePrefix === undefined ? {} : { tablePrefix: options.tablePrefix }),
    ...(options.createTables === undefined ? {} : { createTables: options.createTables }),
  })
}
