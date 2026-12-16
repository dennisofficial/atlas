import {
  SESSION_LOG_EVENTS_STORE,
  SESSION_LOG_META_STORE,
  SESSION_LOG_SNAPSHOTS_STORE,
} from './indexed-db-connection'
import { requestDone, transactionDone } from './indexed-db-requests'
import type { IdbDatabase, IdbObjectStore, IdbKeyRange } from './indexed-db-types'
import {
  ARCHIVE_MARKERS_KEY,
  archiveMarkersOf,
  planArchiveGc,
  withoutArchiveMarker,
  type SessionArchiveState,
} from './session-log-gc'

const readMarkers = async (store: IdbObjectStore) => {
  const raw = await requestDone(store.get(ARCHIVE_MARKERS_KEY))
  return archiveMarkersOf(
    typeof raw === 'object' && raw !== null && 'value' in raw ? raw.value : undefined,
  )
}

export const forgetArchive = async (args: {
  store: IdbObjectStore
  sessionId: string
}): Promise<void> => {
  const markers = await readMarkers(args.store)
  const value = withoutArchiveMarker({ markers, sessionId: args.sessionId })
  if (value !== markers) args.store.put({ key: ARCHIVE_MARKERS_KEY, value })
}

export const collectArchivedFromIndexedDb = async (args: {
  db: IdbDatabase
  sessionRange: (sessionId: string) => IdbKeyRange
  sessions: readonly SessionArchiveState[]
  now: number
}): Promise<void> => {
  const tx = args.db.transaction(
    [SESSION_LOG_EVENTS_STORE, SESSION_LOG_SNAPSHOTS_STORE, SESSION_LOG_META_STORE],
    'readwrite',
  )
  const done = transactionDone(tx)
  done.catch(() => undefined)
  const snapshots = tx.objectStore(SESSION_LOG_SNAPSHOTS_STORE)
  const meta = tx.objectStore(SESSION_LOG_META_STORE)
  const [keys, markers] = await Promise.all([
    requestDone(snapshots.getAllKeys()),
    readMarkers(meta),
  ])
  const cached = keys.filter((key): key is string => typeof key === 'string')
  const plan = planArchiveGc({ cached, sessions: args.sessions, markers, now: args.now })
  const events = tx.objectStore(SESSION_LOG_EVENTS_STORE)
  for (const sessionId of plan.deletions) {
    events.delete(args.sessionRange(sessionId))
    snapshots.delete(sessionId)
  }
  if (plan.markers !== markers) meta.put({ key: ARCHIVE_MARKERS_KEY, value: plan.markers })
  await done
}
