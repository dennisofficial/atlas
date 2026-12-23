import { resolve } from 'node:path'

import type { RemoteEventStore } from './port'
import { ESqlDialect, sqlEventStore, type SqlRunner, type SqlValue } from './sql'

type SqliteStatement = {
  run(...params: readonly SqlValue[]): unknown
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

export type SqliteEventStoreTarget = string | SqliteEventStoreTargetOptions

export type SqliteEventStoreTargetOptions = {
  path: string
  /** Create the tables on first use. Set `false` when a migration owns them. Defaults to `true`. */
  createTables?: boolean | undefined
}

const databasePath = (path: string): string =>
  path === ':memory:' || path.startsWith('file:') ? path : resolve(path)

const sqliteSpecifier = (): string =>
  typeof Bun === 'undefined' ? ['node', 'sqlite'].join(':') : ['bun', 'sqlite'].join(':')

const open = async (path: string): Promise<SqliteDatabase> => {
  const module: SqliteModule = await import(sqliteSpecifier())
  const Database = module.Database ?? module.DatabaseSync
  if (Database === undefined) throw new Error('No SQLite binding in this runtime')
  const db = new Database(path)
  db.exec('PRAGMA busy_timeout = 5000')
  return db
}

const queueOf = new Map<string, Promise<unknown>>()

const serialize = <T>(key: string, fn: () => Promise<T>): Promise<T> => {
  const previous = queueOf.get(key) ?? Promise.resolve()
  const next = previous.then(fn, fn)
  const tail = next.then(
    () => undefined,
    () => undefined,
  )
  queueOf.set(key, tail)
  void tail.then(() => {
    if (queueOf.get(key) === tail) queueOf.delete(key)
  })
  return next
}

/** A SQL event store on `bun:sqlite`, like `sqliteRuntime`. */
export const sqliteEventStore = (target: SqliteEventStoreTarget): RemoteEventStore => {
  const options = typeof target === 'string' ? { path: target } : target
  const path = databasePath(options.path)
  let opening: Promise<SqliteDatabase> | undefined
  const database = (): Promise<SqliteDatabase> => (opening ??= open(path))
  const query: SqlRunner = (sql, params = []) =>
    serialize(path, async () => {
      const db = await database()
      const statement = db.prepare(sql)
      if (/^\s*(select|with)\b/i.test(sql) || /returning\b/i.test(sql))
        return statement.all(...params) as Readonly<Record<string, unknown>>[]
      statement.run(...params)
      return []
    })
  return sqlEventStore({
    query,
    dialect: ESqlDialect.Sqlite,
    ...(options.createTables === undefined ? {} : { createTables: options.createTables }),
  })
}
