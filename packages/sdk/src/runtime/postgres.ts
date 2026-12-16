import type { ObservableRuntime } from '../runtime'
import { createSqlRuntime, type SqlQuery, type SqlValue } from './sql-runtime'

export type PostgresResult = { rows: readonly unknown[]; rowCount: number | null }

export type PostgresQueryable = {
  query(text: string, values?: unknown[]): Promise<PostgresResult>
}

export type PostgresClient = PostgresQueryable & { release(): void }

export type PostgresPool = PostgresQueryable & { connect(): Promise<PostgresClient> }

export type PostgresRuntimeOptions = { db: PostgresPool; leaseMs?: number }

const POSTGRES_NOW = `cast(extract(epoch from clock_timestamp()) * 1000 as bigint)`

const numbered = (sql: string): string => {
  let index = 0
  return sql.replace(/\?/g, () => `$${(index += 1)}`)
}

const queryOf = (target: PostgresQueryable): SqlQuery => ({
  run: async (sql, params = []) => {
    const result = await target.query(numbered(sql), [...params])
    return { changes: result.rowCount ?? 0 }
  },
  get: async <Row>(sql: string, params: readonly SqlValue[] = []) => {
    const result = await target.query(numbered(sql), [...params])
    return result.rows[0] as Row | undefined
  },
  all: async <Row>(sql: string, params: readonly SqlValue[] = []) => {
    const result = await target.query(numbered(sql), [...params])
    return result.rows as Row[]
  },
})

const isSchemaConflict = (error: unknown): boolean => {
  if (typeof error !== 'object' || error === null) return false
  const { code } = error as { code?: unknown }
  return code === '42P07' || code === '42710' || code === '23505'
}

export const postgresRuntime = (options: PostgresRuntimeOptions): ObservableRuntime => {
  const { db } = options

  return createSqlRuntime({
    leaseMs: options.leaseMs,
    driver: {
      kind: 'postgres',
      now: POSTGRES_NOW,
      lockLease: 'FOR UPDATE',
      run: (sql, params) => queryOf(db).run(sql, params),
      get: <Row>(sql: string, params?: readonly SqlValue[]) => queryOf(db).get<Row>(sql, params),
      all: <Row>(sql: string, params?: readonly SqlValue[]) => queryOf(db).all<Row>(sql, params),
      transaction: async (fn) => {
        const client = await db.connect()
        try {
          await client.query('BEGIN')
          const result = await fn(queryOf(client))
          await client.query('COMMIT')
          return result
        } catch (error) {
          await client.query('ROLLBACK').catch(() => undefined)
          throw error
        } finally {
          client.release()
        }
      },
      isSchemaConflict,
      close: async () => undefined,
    },
  })
}
