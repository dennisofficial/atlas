import {
  createSqliteSessionLog,
  gcSessionLog,
  memorySessionLog,
  type SessionLog,
} from '@dltech/atlas-client/stream'
import { randomUUID } from 'expo-crypto'

import { openSqliteExecutor } from '../../storage/sqlite-executor'
import { eventSchema } from './registered-plugins'
import { closeQueuedLog, queuedSessionLog, type QueuedSessionLog } from './session-cache-queue'

export const SESSION_LOG_DATABASE = 'atlas-sessions'

const RELOAD_DRAIN_TIMEOUT_MS = 1_000

type HeldLog = { log: QueuedSessionLog; closeDatabase: () => Promise<void> }

const closeNothing = async (): Promise<void> => undefined

let held: HeldLog | undefined
let opening: Promise<HeldLog> | undefined

const open = async (): Promise<HeldLog> => {
  try {
    const db = await openSqliteExecutor(SESSION_LOG_DATABASE)
    const stored = createSqliteSessionLog({ db, eventSchema, createStoreId: randomUUID })
    await stored.prepare()
    return { log: queuedSessionLog(stored), closeDatabase: () => db.closeAsync() }
  } catch {
    return { log: queuedSessionLog(memorySessionLog()), closeDatabase: closeNothing }
  }
}

const queueOf = (): Promise<QueuedSessionLog> => {
  opening ??= open().then((opened) => {
    held = opened
    return opened
  })
  return opening.then((opened) => opened.log)
}

const deferred = <T>(run: (log: SessionLog) => Promise<T>): Promise<T> => queueOf().then(run)

export const sessionLog = (): SessionLog => ({
  appendPage: (args) => deferred((log) => log.appendPage(args)),
  readRange: (args) => deferred((log) => log.readRange(args)),
  readTail: (args) => deferred((log) => log.readTail(args)),
  readBefore: (args) => deferred((log) => log.readBefore(args)),
  loadSnapshot: (sessionId) => deferred((log) => log.loadSnapshot(sessionId)),
  saveSnapshot: (args) => deferred((log) => log.saveSnapshot(args)),
  deleteSession: (sessionId) => deferred((log) => log.deleteSession(sessionId)),
  listSessions: () => deferred((log) => log.listSessions()),
  clear: () => deferred((log) => log.clear()),
  storeId: () => deferred((log) => log.storeId?.() ?? Promise.resolve(undefined)),
  collectArchived: (args) => deferred((log) => gcSessionLog({ log, ...args })),
})

export const clearSessionLog = async (): Promise<void> => {
  const current = held?.log
  await current?.drain().catch(() => undefined)
  await current?.clear().catch(() => undefined)
  current?.stop()
  held = undefined
  opening = undefined
}

const stoppedLog = (): HeldLog => {
  const log = queuedSessionLog(memorySessionLog())
  log.stop()
  return { log, closeDatabase: closeNothing }
}

export const closeSessionLogBeforeReload = async (): Promise<void> => {
  const pending = opening
  opening = Promise.resolve(stoppedLog())
  held = undefined
  if (pending === undefined) return
  await closeQueuedLog({ ...(await pending), drainTimeoutMs: RELOAD_DRAIN_TIMEOUT_MS })
}
