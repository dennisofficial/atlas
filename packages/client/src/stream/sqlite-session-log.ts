import { recordEventSchema, type RecordEvent } from '@dltech/atlas-core'
import type { z } from 'zod'

import { logSnapshotOf } from './session-log-record'
import {
  ARCHIVE_MARKERS_KEY,
  archiveMarkersOf,
  planArchiveGc,
  withoutArchiveMarker,
  type ArchiveMarkers,
} from './session-log-gc'
import { SESSION_LOG_STRUCTURE_VERSION, higherCursorOf, type SessionLog } from './session-log'
import type { SessionCursor } from './session-window'
import type { SqliteExecutor } from './sqlite-executor'

const SCHEMA = `
CREATE TABLE IF NOT EXISTS session_log_events (
  session_id TEXT NOT NULL,
  seq INTEGER NOT NULL,
  raw TEXT NOT NULL,
  PRIMARY KEY (session_id, seq)
);
CREATE TABLE IF NOT EXISTS session_log_snapshots (
  session_id TEXT PRIMARY KEY,
  version INTEGER NOT NULL,
  cursor TEXT NOT NULL,
  visibility TEXT NOT NULL,
  pending TEXT NOT NULL,
  view TEXT NOT NULL,
  view_key TEXT NOT NULL DEFAULT '',
  failure_message TEXT NOT NULL,
  durable TEXT NOT NULL,
  command_log TEXT NOT NULL,
  quick_stops TEXT NOT NULL DEFAULT 'null',
  through_seq INTEGER NOT NULL,
  folded_through INTEGER,
  complete_from INTEGER NOT NULL DEFAULT 1,
  head TEXT
);
CREATE TABLE IF NOT EXISTS session_log_meta (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);`

const parse = (raw: unknown): unknown => {
  if (typeof raw !== 'string') return undefined
  try {
    return JSON.parse(raw)
  } catch {
    return undefined
  }
}

const rowOf = (raw: unknown): Record<string, unknown> | undefined =>
  typeof raw === 'object' && raw !== null ? (raw as Record<string, unknown>) : undefined

const cursorOf = (raw: unknown): SessionCursor | undefined => {
  const value = parse(raw)
  if (typeof value !== 'object' || value === null) return undefined
  const seq: unknown = Reflect.get(value, 'seq')
  const hash: unknown = Reflect.get(value, 'hash')
  return typeof seq === 'number' && typeof hash === 'string' ? { seq, hash } : undefined
}

const eventsOf = (
  rows: readonly unknown[],
  schema: z.ZodType<RecordEvent>,
): readonly RecordEvent[] =>
  rows.flatMap((row) => {
    const parsed = schema.safeParse(parse(rowOf(row)?.raw))
    return parsed.success ? [parsed.data] : []
  })

const snapshotRowOf = (row: Record<string, unknown>): unknown => ({
  snapshot: {
    version: row.version,
    cursor: parse(row.cursor),
    visibility: parse(row.visibility),
    pending: parse(row.pending),
    view: parse(row.view),
    viewKey: row.view_key,
    failureMessage: parse(row.failure_message),
    durable: parse(row.durable),
    commandLog: parse(row.command_log),
    quickStops: parse(row.quick_stops) ?? undefined,
    throughSeq: row.through_seq,
    foldedThrough: row.folded_through ?? undefined,
    completeFrom: typeof row.complete_from === 'number' ? row.complete_from : 1,
  },
  head: parse(row.head),
})

export const createSqliteSessionLog = (args: {
  db: SqliteExecutor
  eventSchema?: z.ZodType<RecordEvent> | undefined
  createStoreId: () => string
}): SessionLog & { prepare(): Promise<void> } => {
  const { db } = args
  const schema = args.eventSchema ?? recordEventSchema

  const prepare = async (): Promise<void> => {
    const [version] = await db.getAllAsync('PRAGMA user_version')
    if (Number(rowOf(version)?.user_version ?? 0) !== SESSION_LOG_STRUCTURE_VERSION) {
      await db.execAsync(
        'DROP TABLE IF EXISTS session_log_events; DROP TABLE IF EXISTS session_log_snapshots;',
      )
      await db.execAsync(`PRAGMA user_version = ${SESSION_LOG_STRUCTURE_VERSION}`)
    }
    await db.execAsync(SCHEMA)
    const columns = await db.getAllAsync('PRAGMA table_info(session_log_snapshots)')
    if (!columns.some((column) => rowOf(column)?.name === 'folded_through')) {
      await db.execAsync('ALTER TABLE session_log_snapshots ADD COLUMN folded_through INTEGER')
    }
    if (!columns.some((column) => rowOf(column)?.name === 'complete_from')) {
      await db.execAsync(
        'ALTER TABLE session_log_snapshots ADD COLUMN complete_from INTEGER NOT NULL DEFAULT 1',
      )
    }
  }

  const deleteRows = async (sessionId: string): Promise<void> => {
    await db.runAsync('DELETE FROM session_log_events WHERE session_id = ?', sessionId)
    await db.runAsync('DELETE FROM session_log_snapshots WHERE session_id = ?', sessionId)
  }

  const readMarkers = async (): Promise<ArchiveMarkers> => {
    const [row] = await db.getAllAsync(
      'SELECT value FROM session_log_meta WHERE key = ?',
      ARCHIVE_MARKERS_KEY,
    )
    return archiveMarkersOf(parse(rowOf(row)?.value))
  }

  const writeMarkers = async (markers: ArchiveMarkers): Promise<void> => {
    await db.runAsync(
      'INSERT OR REPLACE INTO session_log_meta (key, value) VALUES (?, ?)',
      ARCHIVE_MARKERS_KEY,
      JSON.stringify(markers),
    )
  }

  const dropSession = (sessionId: string): Promise<void> =>
    db.withTransactionAsync(async () => {
      await deleteRows(sessionId)
      const markers = await readMarkers()
      const next = withoutArchiveMarker({ markers, sessionId })
      if (next !== markers) await writeMarkers(next)
    })

  const cachedSessions = async (): Promise<readonly string[]> => {
    const rows = await db.getAllAsync('SELECT session_id FROM session_log_snapshots')
    return rows.flatMap((row) => {
      const sessionId = rowOf(row)?.session_id
      return typeof sessionId === 'string' ? [sessionId] : []
    })
  }

  const readDescending = async (sql: string, params: readonly (string | number)[]) => {
    const rows = await db.getAllAsync(sql, ...params)
    return eventsOf([...rows].reverse(), schema)
  }

  return {
    prepare,
    appendPage: ({ sessionId, events, head }) =>
      db.withTransactionAsync(async () => {
        for (const event of events) {
          await db.runAsync(
            'INSERT OR REPLACE INTO session_log_events (session_id, seq, raw) VALUES (?, ?, ?)',
            sessionId,
            event.seq,
            JSON.stringify(event),
          )
        }
        const [existing] = await db.getAllAsync(
          'SELECT head FROM session_log_snapshots WHERE session_id = ?',
          sessionId,
        )
        const nextHead = higherCursorOf(cursorOf(rowOf(existing)?.head), head)
        await db.runAsync(
          `INSERT INTO session_log_snapshots (session_id, version, cursor, visibility, pending, view, failure_message, durable, command_log, quick_stops, through_seq, head)
           VALUES (?, 0, 'null', '{}', '{}', '{}', '{}', '[]', '[]', 'null', 0, ?)
           ON CONFLICT(session_id) DO UPDATE SET head = excluded.head`,
          sessionId,
          JSON.stringify(nextHead),
        )
      }),
    readRange: async ({ sessionId, fromSeq, toSeq }) => {
      const rows = await db.getAllAsync(
        'SELECT raw FROM session_log_events WHERE session_id = ? AND seq BETWEEN ? AND ? ORDER BY seq',
        sessionId,
        fromSeq,
        toSeq,
      )
      return eventsOf(rows, schema)
    },
    readTail: ({ sessionId, count }) =>
      readDescending(
        'SELECT raw FROM session_log_events WHERE session_id = ? ORDER BY seq DESC LIMIT ?',
        [sessionId, count],
      ),
    readBefore: ({ sessionId, seq, count }) =>
      readDescending(
        'SELECT raw FROM session_log_events WHERE session_id = ? AND seq < ? ORDER BY seq DESC LIMIT ?',
        [sessionId, seq, count],
      ),
    loadSnapshot: async (sessionId) => {
      const [row] = await db.getAllAsync(
        'SELECT * FROM session_log_snapshots WHERE session_id = ?',
        sessionId,
      )
      const found = rowOf(row)
      if (found === undefined || (found.version === 0 && found.cursor === 'null')) return undefined
      const loaded = logSnapshotOf(snapshotRowOf(found))
      if (loaded === undefined) await dropSession(sessionId)
      return loaded
    },
    saveSnapshot: ({ sessionId, snapshot }) =>
      db.runAsync(
        `INSERT INTO session_log_snapshots (session_id, version, cursor, visibility, pending, view, view_key, failure_message, durable, command_log, quick_stops, through_seq, folded_through, complete_from, head)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL)
         ON CONFLICT(session_id) DO UPDATE SET
           version = excluded.version,
           cursor = excluded.cursor,
           visibility = excluded.visibility,
           pending = excluded.pending,
           view = excluded.view,
           view_key = excluded.view_key,
           failure_message = excluded.failure_message,
           durable = excluded.durable,
           command_log = excluded.command_log,
           quick_stops = excluded.quick_stops,
           through_seq = excluded.through_seq,
           folded_through = excluded.folded_through,
           complete_from = excluded.complete_from`,
        sessionId,
        snapshot.version,
        JSON.stringify(snapshot.cursor ?? null),
        JSON.stringify(snapshot.visibility),
        JSON.stringify(snapshot.pending),
        JSON.stringify(snapshot.view),
        snapshot.viewKey,
        JSON.stringify(snapshot.failureMessage),
        JSON.stringify(snapshot.durable),
        JSON.stringify(snapshot.commandLog),
        JSON.stringify(snapshot.quickStops ?? null),
        snapshot.throughSeq,
        snapshot.foldedThrough ?? null,
        snapshot.completeFrom,
      ),
    deleteSession: dropSession,
    listSessions: cachedSessions,
    collectArchived: ({ sessions, now }) =>
      db.withTransactionAsync(async () => {
        const previous = await readMarkers()
        const plan = planArchiveGc({
          cached: await cachedSessions(),
          sessions,
          markers: previous,
          now,
        })
        for (const sessionId of plan.deletions) await deleteRows(sessionId)
        if (previous !== plan.markers) await writeMarkers(plan.markers)
      }),
    clear: () =>
      db.withTransactionAsync(async () => {
        await db.execAsync('DELETE FROM session_log_events; DELETE FROM session_log_snapshots;')
        await db.runAsync('DELETE FROM session_log_meta WHERE key = ?', ARCHIVE_MARKERS_KEY)
      }),
    storeId: async () => {
      const read = async () => {
        const [row] = await db.getAllAsync(
          "SELECT value FROM session_log_meta WHERE key = 'store-id'",
        )
        const value = rowOf(row)?.value
        return typeof value === 'string' ? value : undefined
      }
      const stored = await read()
      if (stored !== undefined) return stored
      await db.runAsync(
        "INSERT OR IGNORE INTO session_log_meta (key, value) VALUES ('store-id', ?)",
        args.createStoreId(),
      )
      return read()
    },
  }
}
