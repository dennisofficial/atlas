import { stat } from 'node:fs/promises'
import { resolve } from 'node:path'

import type { ObservableRuntime } from '../runtime'
import { createSqlRuntime, type SqlQuery, type SqlValue } from './sql-runtime'

type SqliteStatement = {
  run(...params: readonly SqlValue[]): unknown
  get(...params: readonly SqlValue[]): unknown
  all(...params: readonly SqlValue[]): unknown[]
}

type SqliteDatabase = {
  prepare(sql: string): SqliteStatement
  exec(sql: string): void
  close(): void
}

type SqliteModule = {
  Database?: new (path: string) => SqliteDatabase
  DatabaseSync?: new (path: string) => SqliteDatabase
}

export type SqliteRuntimeTarget = string | { path: string; leaseMs?: number }

const SQLITE_NOW = `cast((julianday('now') - 2440587.5) * 86400000 as integer)`

const SQLITE_QUEUES = new Map<string, Promise<unknown>>()

const databasePath = (path: string): string =>
  path === ':memory:' || path.startsWith('file:') ? path : resolve(path)

// The Workflow and Vercel bundlers resolve every literal `import()`, so the specifier stays computed.
const sqliteSpecifier = (): string =>
  typeof Bun === 'undefined' ? ['node', 'sqlite'].join(':') : ['bun', 'sqlite'].join(':')

const sqliteModule = async (): Promise<SqliteModule> => {
  const module: SqliteModule = await import(sqliteSpecifier())
  return module
}

const connect = async (path: string): Promise<SqliteDatabase> => {
  const module = await sqliteModule()
  const Database = module.Database ?? module.DatabaseSync
  if (Database === undefined) throw new Error('No SQLite binding in this runtime')
  const db = new Database(path)
  db.exec('PRAGMA busy_timeout = 5000')
  return db
}

const changesOf = (result: unknown): number => {
  if (typeof result !== 'object' || result === null) return 0
  const { changes } = result as { changes?: unknown }
  return Number(changes ?? 0)
}

const queryOf = (db: SqliteDatabase): SqlQuery => ({
  run: async (sql, params = []) => ({ changes: changesOf(db.prepare(sql).run(...params)) }),
  get: async <Row>(sql: string, params: readonly SqlValue[] = []) =>
    (db.prepare(sql).get(...params) ?? undefined) as Row | undefined,
  all: async <Row>(sql: string, params: readonly SqlValue[] = []) =>
    db.prepare(sql).all(...params) as Row[],
})

const isSchemaConflict = (error: unknown): boolean =>
  error instanceof Error && /already exists/i.test(error.message)

const settled = (): undefined => undefined

const serialize = <T>(key: string, fn: () => Promise<T>): Promise<T> => {
  const previous = SQLITE_QUEUES.get(key) ?? Promise.resolve()
  const next = previous.then(fn, fn)
  const tail = next.then(settled, settled)
  SQLITE_QUEUES.set(key, tail)
  void tail.then(() => {
    if (SQLITE_QUEUES.get(key) === tail) SQLITE_QUEUES.delete(key)
  })
  return next
}

export const sqliteRuntime = (target: SqliteRuntimeTarget): ObservableRuntime => {
  const options = typeof target === 'string' ? { path: target } : target
  const path = databasePath(options.path)
  let opening: Promise<SqliteDatabase> | undefined

  const open = (): Promise<SqliteDatabase> => {
    opening ??= connect(path)
    return opening
  }

  const read = <T>(fn: (db: SqliteDatabase) => Promise<T>): Promise<T> =>
    serialize(path, async () => fn(await open()))

  return createSqlRuntime({
    leaseMs: options.leaseMs,
    driver: {
      kind: 'sqlite',
      exists: async () => {
        if (opening || path === ':memory:' || path.startsWith('file:')) return true
        try {
          await stat(path)
          return true
        } catch (error) {
          if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
          return false
        }
      },
      now: SQLITE_NOW,
      lockLease: '',
      run: (sql, params) => read((db) => queryOf(db).run(sql, params)),
      get: <Row>(sql: string, params?: readonly SqlValue[]) =>
        read((db) => queryOf(db).get<Row>(sql, params)),
      all: <Row>(sql: string, params?: readonly SqlValue[]) =>
        read((db) => queryOf(db).all<Row>(sql, params)),
      transaction: async (fn) =>
        read(async (db) => {
          db.exec('BEGIN IMMEDIATE')
          try {
            const result = await fn(queryOf(db))
            db.exec('COMMIT')
            return result
          } catch (error) {
            db.exec('ROLLBACK')
            throw error
          }
        }),
      isSchemaConflict,
      close: () =>
        serialize(path, async () => {
          const db = await opening
          if (db === undefined) return
          opening = undefined
          db.close()
        }),
    },
  })
}
