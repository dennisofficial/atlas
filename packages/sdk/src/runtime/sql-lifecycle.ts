import { EAgentStatus, type LifecycleMark, type RuntimeSnapshot } from '../lifecycle'
import { RUNTIME_TABLE } from './schema'
import type { SqlQuery } from './sql-runtime'

type SnapshotRow = {
  last_seq: unknown
  live: unknown
  pending_inputs: unknown
  last_pending_id?: unknown
  mark_seq?: unknown
  mark_body?: unknown
  event_body?: string | null
}

export type LifecycleSql = {
  readonly upsertMark: string
  readonly clearMark: string
  readonly readMark: string
  readonly snapshot: string
  readonly snapshotWithoutMark: string
}

const unavailable = /no such table: (?:main\.)?atlas_sdk_runtime_/i

export const isMissingRelation = (error: unknown): boolean => {
  if (typeof error !== 'object' || error === null) return false
  const { code, message } = error as { code?: unknown; message?: unknown }
  if (code === '42P01') return true
  return typeof message === 'string' && unavailable.test(message)
}

const snapshotSql = (args: { now: string; withMark: boolean }): string => {
  const mark = args.withMark ? ', m.seq AS mark_seq, m.mark AS mark_body' : ''
  const join = args.withMark
    ? `LEFT JOIN ${RUNTIME_TABLE.lifecycle} m ON m.thread_id = t.thread_id`
    : ''
  return `WITH snapshot AS MATERIALIZED (
     SELECT t.thread_id, t.last_seq,
       CASE WHEN l.expires_at > ${args.now} THEN 1 ELSE 0 END AS live,
       (SELECT count(*) FROM ${RUNTIME_TABLE.inbox} i
         WHERE i.thread_id = t.thread_id AND i.consumed = 0) AS pending_inputs,
       (SELECT max(id) FROM ${RUNTIME_TABLE.inbox} i
         WHERE i.thread_id = t.thread_id AND i.consumed = 0) AS last_pending_id
       ${mark}
     FROM ${RUNTIME_TABLE.thread} t
     LEFT JOIN ${RUNTIME_TABLE.lease} l ON l.thread_id = t.thread_id
     ${join}
     WHERE t.thread_id = ?
   ) SELECT s.*, e.body AS event_body FROM snapshot s
     LEFT JOIN ${RUNTIME_TABLE.event} e ON e.thread_id = s.thread_id
     ORDER BY e.seq`
}

export const lifecycleSql = (args: { now: string }): LifecycleSql => ({
  upsertMark: `INSERT INTO ${RUNTIME_TABLE.lifecycle} (thread_id, seq, mark)
    VALUES (?, ?, ?) ON CONFLICT (thread_id) DO UPDATE SET seq = excluded.seq, mark = excluded.mark`,
  clearMark: `DELETE FROM ${RUNTIME_TABLE.lifecycle} WHERE thread_id = ?`,
  readMark: `SELECT mark FROM ${RUNTIME_TABLE.lifecycle} WHERE thread_id = ?`,
  snapshot: snapshotSql({ now: args.now, withMark: true }),
  snapshotWithoutMark: snapshotSql({ now: args.now, withMark: false }),
})

const liveOf = (value: unknown): boolean => value === true || Number(value) === 1

const markOf = (row: SnapshotRow, lastSeq: number): LifecycleMark | undefined => {
  if (row.mark_body === undefined || row.mark_body === null) return undefined
  const mark = JSON.parse(String(row.mark_body)) as LifecycleMark
  if (mark.status === EAgentStatus.Stopping) return mark
  return Number(row.mark_seq) === lastSeq ? mark : undefined
}

const snapshotOf = (rows: readonly SnapshotRow[]): RuntimeSnapshot => {
  const first = rows[0]
  if (first === undefined) return { events: [], live: false, pendingInputs: 0 }
  const lastSeq = Number(first.last_seq)
  const events = rows.flatMap((row) =>
    row.event_body === undefined || row.event_body === null
      ? []
      : [JSON.parse(row.event_body) as unknown],
  )
  const mark = markOf(first, lastSeq)
  const lastPendingId = first.last_pending_id
  return {
    events,
    live: liveOf(first.live),
    pendingInputs: Number(first.pending_inputs ?? 0),
    ...(mark === undefined ? {} : { mark }),
    ...(lastPendingId === undefined || lastPendingId === null
      ? {}
      : { lastPendingId: Number(lastPendingId) }),
  }
}

const readRows = async (
  query: SqlQuery,
  statement: string,
  threadId: string,
): Promise<readonly SnapshotRow[] | undefined> => {
  try {
    return await query.all<SnapshotRow>(statement, [threadId])
  } catch (error) {
    if (isMissingRelation(error)) return undefined
    throw error
  }
}

export const inspectSnapshot = async (args: {
  query: SqlQuery
  statements: LifecycleSql
  threadId: string
}): Promise<RuntimeSnapshot> => {
  const { query, statements, threadId } = args
  const rows =
    (await readRows(query, statements.snapshot, threadId)) ??
    (await readRows(query, statements.snapshotWithoutMark, threadId))
  return rows === undefined ? snapshotOf([]) : snapshotOf(rows)
}
