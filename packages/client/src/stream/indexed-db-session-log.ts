import { recordEventSchema, type RecordEvent } from '@dltech/atlas-core'
import type { z } from 'zod'

import {
  defaultIndexedDbFactory,
  defaultKeyRangeFactory,
  type IdbDatabase,
  type IdbFactory,
  type IdbKeyRangeFactory,
} from './indexed-db-types'
import { logSnapshotOf } from './session-log-record'
import { type SessionLog, higherCursorOf, newStoreId, type SessionLogSnapshot } from './session-log'
import { readOrCreateStoreId } from './indexed-db-store-id'
import {
  createSessionLogDatabase,
  SESSION_LOG_EVENTS_STORE,
  SESSION_LOG_META_STORE,
  SESSION_LOG_SNAPSHOTS_STORE,
} from './indexed-db-connection'
import { collectArchivedFromIndexedDb, forgetArchive } from './indexed-db-archive-gc'
import { ARCHIVE_MARKERS_KEY } from './session-log-gc'
import { requestDone, transactionDone } from './indexed-db-requests'
import { eventsOf, readEventCursor, rowsOf, type LogRow } from './indexed-db-events'

export {
  SESSION_LOG_DB,
  SESSION_LOG_DB_VERSION,
  SESSION_LOG_EVENTS_STORE,
  SESSION_LOG_META_STORE,
  SESSION_LOG_SNAPSHOTS_STORE,
  SESSION_LOG_LEGACY_STORES,
} from './indexed-db-connection'

type SnapshotRow = {
  sessionId: string
  snapshot: SessionLogSnapshot | undefined
  head: { seq: number; hash: string } | undefined
}

export function createIndexedDbSessionLog(args: {
  factory: IdbFactory | undefined
  keyRanges?: IdbKeyRangeFactory | undefined
  eventSchema?: z.ZodType<RecordEvent> | undefined
  createStoreId?: (() => string) | undefined
}): SessionLog {
  const { factory } = args
  const keyRanges = args.keyRanges ?? defaultKeyRangeFactory()
  const schema = args.eventSchema ?? recordEventSchema
  const sessionRange = (sessionId: string) =>
    keyRanges === undefined
      ? undefined
      : keyRanges.bound([sessionId, 0], [sessionId, Number.MAX_SAFE_INTEGER])

  const database = factory === undefined ? undefined : createSessionLogDatabase(factory)
  const storeIds = new WeakMap<IdbDatabase, Promise<string | undefined>>()

  const withDatabase = async <T>({
    fallback,
    use,
  }: {
    fallback: T
    use: (db: IdbDatabase) => Promise<T>
  }): Promise<T> => {
    if (database === undefined) return fallback
    return use(await database())
  }

  const readRange = (params: {
    sessionId: string
    fromSeq: number
    toSeq: number
  }): Promise<readonly RecordEvent[]> =>
    withDatabase<readonly RecordEvent[]>({
      fallback: [],
      use: async (db) => {
        const tx = db.transaction(SESSION_LOG_EVENTS_STORE, 'readonly')
        const range =
          keyRanges === undefined
            ? undefined
            : keyRanges.bound([params.sessionId, params.fromSeq], [params.sessionId, params.toSeq])
        const rows = rowsOf(
          await requestDone(tx.objectStore(SESSION_LOG_EVENTS_STORE).getAll(range)),
        )
        return eventsOf(
          [...rows].sort((a, b) => a.seq - b.seq),
          schema,
        )
      },
    })

  return {
    appendPage: ({ sessionId, events, head }) =>
      withDatabase<void>({
        fallback: undefined,
        use: async (db) => {
          const tx = db.transaction(
            [SESSION_LOG_EVENTS_STORE, SESSION_LOG_SNAPSHOTS_STORE],
            'readwrite',
          )
          const done = transactionDone(tx)
          done.catch(() => undefined)
          const store = tx.objectStore(SESSION_LOG_EVENTS_STORE)
          for (const event of events) {
            store.put({ sessionId, seq: event.seq, event } satisfies LogRow)
          }
          const snapshots = tx.objectStore(SESSION_LOG_SNAPSHOTS_STORE)
          const existing = await requestDone(snapshots.get(sessionId))
          const row = existing === undefined ? undefined : (existing as SnapshotRow)
          snapshots.put({
            sessionId,
            snapshot: row?.snapshot,
            head: higherCursorOf(row?.head, head),
          } satisfies SnapshotRow)
          await done
        },
      }),
    readRange,
    readTail: ({ sessionId, count }) =>
      withDatabase<readonly RecordEvent[]>({
        fallback: [],
        use: (db) =>
          readEventCursor({
            store: db
              .transaction(SESSION_LOG_EVENTS_STORE, 'readonly')
              .objectStore(SESSION_LOG_EVENTS_STORE),
            range: sessionRange(sessionId),
            count,
            direction: 'prev',
            schema,
          }),
      }),
    readBefore: ({ sessionId, seq, count }) =>
      withDatabase<readonly RecordEvent[]>({
        fallback: [],
        use: (db) =>
          readEventCursor({
            store: db
              .transaction(SESSION_LOG_EVENTS_STORE, 'readonly')
              .objectStore(SESSION_LOG_EVENTS_STORE),
            range:
              keyRanges === undefined
                ? undefined
                : keyRanges.bound([sessionId, 0], [sessionId, seq - 1]),
            count,
            direction: 'prev',
            schema,
          }),
      }),
    loadSnapshot: (sessionId) =>
      withDatabase<SessionLogSnapshot | undefined>({
        fallback: undefined,
        use: async (db) => {
          const tx = db.transaction(SESSION_LOG_SNAPSHOTS_STORE, 'readonly')
          const raw = await requestDone(tx.objectStore(SESSION_LOG_SNAPSHOTS_STORE).get(sessionId))
          const loaded = logSnapshotOf(raw)
          const headOnly =
            typeof raw === 'object' &&
            raw !== null &&
            'snapshot' in raw &&
            raw.snapshot === undefined
          if (raw !== undefined && !headOnly && loaded === undefined) {
            const cleanup = db.transaction(SESSION_LOG_SNAPSHOTS_STORE, 'readwrite')
            cleanup.objectStore(SESSION_LOG_SNAPSHOTS_STORE).delete(sessionId)
          }
          return loaded
        },
      }),
    saveSnapshot: ({ sessionId, snapshot }) =>
      withDatabase<void>({
        fallback: undefined,
        use: async (db) => {
          const tx = db.transaction(SESSION_LOG_SNAPSHOTS_STORE, 'readwrite')
          const done = transactionDone(tx)
          done.catch(() => undefined)
          const store = tx.objectStore(SESSION_LOG_SNAPSHOTS_STORE)
          const existing = await requestDone(store.get(sessionId))
          const head = existing === undefined ? undefined : (existing as SnapshotRow).head
          store.put({ sessionId, snapshot, head } satisfies SnapshotRow)
          await done
        },
      }),
    deleteSession: (sessionId) =>
      withDatabase<void>({
        fallback: undefined,
        use: async (db) => {
          const tx = db.transaction(
            [SESSION_LOG_EVENTS_STORE, SESSION_LOG_SNAPSHOTS_STORE, SESSION_LOG_META_STORE],
            'readwrite',
          )
          const done = transactionDone(tx)
          done.catch(() => undefined)
          tx.objectStore(SESSION_LOG_EVENTS_STORE).delete(sessionRange(sessionId))
          tx.objectStore(SESSION_LOG_SNAPSHOTS_STORE).delete(sessionId)
          await forgetArchive({ store: tx.objectStore(SESSION_LOG_META_STORE), sessionId })
          await done
        },
      }),
    listSessions: () =>
      withDatabase<readonly string[]>({
        fallback: [],
        use: async (db) => {
          const tx = db.transaction(SESSION_LOG_SNAPSHOTS_STORE, 'readonly')
          const keys = await requestDone(tx.objectStore(SESSION_LOG_SNAPSHOTS_STORE).getAllKeys())
          return keys.filter((key): key is string => typeof key === 'string')
        },
      }),
    clear: () =>
      withDatabase<void>({
        fallback: undefined,
        use: async (db) => {
          const tx = db.transaction(
            [SESSION_LOG_EVENTS_STORE, SESSION_LOG_SNAPSHOTS_STORE, SESSION_LOG_META_STORE],
            'readwrite',
          )
          const done = transactionDone(tx)
          done.catch(() => undefined)
          tx.objectStore(SESSION_LOG_EVENTS_STORE).clear()
          tx.objectStore(SESSION_LOG_SNAPSHOTS_STORE).clear()
          tx.objectStore(SESSION_LOG_META_STORE).delete(ARCHIVE_MARKERS_KEY)
          await done
        },
      }),
    collectArchived: ({ sessions, now }) =>
      withDatabase<void>({
        fallback: undefined,
        use: (db) =>
          keyRanges === undefined
            ? Promise.resolve()
            : collectArchivedFromIndexedDb({ db, sessionRange, sessions, now }),
      }),
    storeId: async () => {
      if (database === undefined) return undefined
      const db = await database().catch(() => undefined)
      if (db === undefined) return undefined
      const held = storeIds.get(db)
      if (held !== undefined) return held
      const pending = readOrCreateStoreId({ db, create: args.createStoreId ?? newStoreId }).catch(
        () => {
          storeIds.delete(db)
          return undefined
        },
      )
      storeIds.set(db, pending)
      return pending
    },
  }
}

export const browserSessionLog = (eventSchema?: z.ZodType<RecordEvent>): SessionLog =>
  createIndexedDbSessionLog({
    factory: defaultIndexedDbFactory(),
    eventSchema,
  })
