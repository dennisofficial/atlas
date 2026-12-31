import { and, isUniqueViolation, not, type Tx } from '@dltech/atlas-db'
import { CALL_CLOSING_TYPES, CALL_TYPES, type Hash } from '@dltech/atlas-core'

import {
  SeqConflictError,
  type ControlSessionRow,
  type ReadEventsByBytesParams,
  type ReadEventsParams,
  type StoredEvent,
  type ThreadWithClock,
} from '../port'
import { iso, toSessionRow, toStoredEvent, toThreadRow } from './postgres-rows'

export const writeThreadHeadIn = async (params: {
  tx: Tx
  threadId: string
  expectedHeadSeq: number
  headSeq: number
  headHash: Hash
  visibility: string
}): Promise<boolean> => {
  const changed = await params.tx.orm.public.Thread.where({
    id: params.threadId,
    headSeq: params.expectedHeadSeq,
  }).updateAndCount({
    headSeq: params.headSeq,
    headHash: params.headHash,
    visibility: params.visibility,
  })
  return changed === 1
}

export const insertEventsIn = async (params: {
  tx: Tx
  rows: readonly StoredEvent[]
}): Promise<void> => {
  try {
    await params.tx.orm.public.Event.createAndCount(
      params.rows.map((row) => ({ ...row, at: new Date(row.at) })),
    )
  } catch (error) {
    if (isUniqueViolation(error)) throw new SeqConflictError()
    throw error
  }
}

export const readEventsIn = async (
  params: { tx: Tx } & ReadEventsParams,
): Promise<StoredEvent[]> => {
  const { onlyTypes, onlySeqs } = params
  if (onlySeqs !== undefined && onlySeqs.length === 0) return []
  let query = params.tx.orm.public.Event.where((e) =>
    and(e.threadId.eq(params.threadId), e.seq.gt(params.afterSeq), e.seq.lte(params.throughSeq)),
  )
  if (onlyTypes !== undefined) query = query.where((e) => e.type.in([...onlyTypes]))
  if (onlySeqs !== undefined) query = query.where((e) => e.seq.in([...onlySeqs]))
  const { excludeTypes } = params
  if (excludeTypes !== undefined) query = query.where((e) => not(e.type.in([...excludeTypes])))
  const rows = await query
    .orderBy((e) => e.seq.asc())
    .limit(params.limit)
    .all()
  return rows.map(toStoredEvent)
}

export const readEventCursorIn = async (params: { tx: Tx; threadId: string; seq: number }) => {
  const row = await params.tx.orm.public.Event.where({ threadId: params.threadId, seq: params.seq })
    .select('seq', 'hash')
    .first()
  return row === null ? undefined : { seq: row.seq, hash: row.hash as Hash }
}

const CALL_ID_PREFIX_CHARS = 256

const CALL_ID_PATTERN = '"callId":"([^"\\\\]+)"'

export const readOpenCallSeqsIn = async (params: {
  tx: Tx
  threadId: string
  throughSeq: number
}): Promise<number[]> => {
  const rows = await params.tx.query(
    params.tx.raw.sql`WITH marks AS (
      SELECT "seq", "type",
        substring(left("canonical", ${CALL_ID_PREFIX_CHARS}::int) FROM ${CALL_ID_PATTERN}::text) AS "callId"
      FROM "public"."Event"
      WHERE "threadId" = ${params.threadId} AND "seq" <= ${params.throughSeq}
        AND "type" = ANY (ARRAY(SELECT jsonb_array_elements_text(${JSON.stringify(CALL_TYPES)}::jsonb)))
    ), grouped AS (
      SELECT "seq", "callId",
        bool_or("type" = ANY (ARRAY(SELECT jsonb_array_elements_text(${JSON.stringify(CALL_CLOSING_TYPES)}::jsonb))))
          OVER (PARTITION BY "callId") AS "closed"
      FROM marks
    )
    SELECT "seq" FROM grouped WHERE "callId" IS NULL OR NOT "closed" ORDER BY "seq"`
      .returnsRow({ seq: 'pg/int4@1' })
      .build(),
  )
  return rows.map((row) => row.seq)
}

export const readThreadWithClockIn = async (params: {
  tx: Tx
  threadId: string
}): Promise<ThreadWithClock | undefined> => {
  const [row] = await params.tx.query(
    params.tx.raw.sql`SELECT t."id", t."sessionId", t."headSeq", t."headHash", t."visibility",
          clock_timestamp() AS "now"
        FROM "public"."Thread" t
        WHERE t."id" = ${params.threadId}`
      .returnsRow({
        id: 'pg/text@1',
        sessionId: 'pg/text@1',
        headSeq: 'pg/int4@1',
        headHash: 'pg/text@1',
        visibility: 'pg/text@1',
        now: 'pg/timestamptz-date@1',
      })
      .build(),
  )
  if (row === undefined) return undefined
  return { thread: toThreadRow(row), now: iso(row.now) }
}

const segmentRowsJson = (segments: ReadEventsByBytesParams['segments']) => {
  const whole = segments
    .filter(({ onlyTypes }) => onlyTypes === undefined)
    .map(({ fromSeq, throughSeq }) => ({ fromSeq, throughSeq }))
  const typed = segments.flatMap(({ fromSeq, throughSeq, onlyTypes }) =>
    [...new Set(onlyTypes)].map((onlyType) => ({ fromSeq, throughSeq, onlyType })),
  )
  return { whole: JSON.stringify(whole), typed: JSON.stringify(typed) }
}

export const readEventsByBytesIn = async (params: { tx: Tx } & ReadEventsByBytesParams) => {
  const segments = segmentRowsJson(params.segments)
  const matchesInSegment = params.tx.raw.sql`AND "seq" >= segment."fromSeq"
    AND "seq" <= segment."throughSeq"
    AND (${params.onlySeqs === undefined}::boolean
      OR "seq" IN (SELECT (jsonb_array_elements_text(${JSON.stringify(params.onlySeqs ?? [])}::jsonb))::int))
    AND (${params.excludeTypes === undefined}::boolean
      OR "type" NOT IN (SELECT jsonb_array_elements_text(${JSON.stringify(params.excludeTypes ?? [])}::jsonb)))
    ORDER BY "seq" LIMIT ${params.limit}`.returnsRow({})
  const rows = await params.tx.query(
    params.tx.raw.sql`WITH candidates AS (
      SELECT event.*
      FROM jsonb_to_recordset(${segments.whole}::jsonb) AS segment("fromSeq" int, "throughSeq" int)
      CROSS JOIN LATERAL (
        SELECT * FROM "public"."Event"
        WHERE "threadId" = ${params.threadId} ${matchesInSegment}
      ) event
      UNION ALL
      SELECT event.*
      FROM jsonb_to_recordset(${segments.typed}::jsonb)
        AS segment("fromSeq" int, "throughSeq" int, "onlyType" text)
      CROSS JOIN LATERAL (
        SELECT * FROM "public"."Event"
        WHERE "threadId" = ${params.threadId} AND "type" = segment."onlyType" ${matchesInSegment}
      ) event
      ORDER BY "seq" LIMIT ${params.limit}
    ), measured AS (
      SELECT *, row_number() OVER (ORDER BY "seq") AS ordinal,
        sum(octet_length("canonical")) OVER (ORDER BY "seq") AS bytes,
        count(*) OVER () AS total
      FROM candidates
    )
    SELECT "threadId", "seq", "id", "epoch", "type", "runId", "at", "prevHash", "hash", "canonical",
      total > count(*) OVER () AS "stoppedEarly"
    FROM measured WHERE ordinal = 1 OR bytes <= ${params.maxBytes}
    ORDER BY "seq"`
      .returnsRow({
        threadId: 'pg/text@1',
        seq: 'pg/int4@1',
        id: 'pg/text@1',
        epoch: 'pg/int4@1',
        type: 'pg/text@1',
        runId: 'pg/text@1',
        at: 'pg/timestamptz-date@1',
        prevHash: 'pg/text@1',
        hash: 'pg/text@1',
        canonical: 'pg/text@1',
        stoppedEarly: 'pg/bool@1',
      })
      .build(),
  )
  return { rows: rows.map(toStoredEvent), stoppedEarly: rows[0]?.stoppedEarly ?? false }
}

export const listSessionsIn = async (params: {
  tx: Tx
  userId: string
  projectId?: string | undefined
  limit: number
}): Promise<ControlSessionRow[]> => {
  const where =
    params.projectId === undefined
      ? { userId: params.userId }
      : { userId: params.userId, projectId: params.projectId }
  const rows = await params.tx.orm.public.Session.where(where)
    .where((session) => session.deletedAt.isNull())
    .orderBy((s) => s.createdAt.desc())
    .limit(params.limit)
    .all()
  return rows.map((row) => toSessionRow(row))
}
