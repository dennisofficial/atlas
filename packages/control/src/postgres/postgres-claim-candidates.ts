import type { Tx } from '@dltech/atlas-db'
import { ARCHIVE_STOP_PAYLOAD, INBOX_KIND_RECORD, type Lease } from '@dltech/atlas-core'
import { PG_PRESENCE_LOCK_NAMESPACE } from '@dltech/atlas-protocol'

import { COMMAND_KIND_LIKE } from '../claim-ops'
import { toLease } from './postgres-rows'

const needingHolderIn = (tx: Tx) =>
  tx.raw
    .sql`SELECT s."id" AS "id", s."createdAt" AS "createdAt", l."retryAfter" AS "retryAfter", l."epoch" AS "epoch"
        FROM (
          SELECT "id", "createdAt", "userId", "mainThreadId" FROM "public"."Session"
            WHERE "archivedAt" IS NULL
          UNION ALL
          SELECT "id", "createdAt", "userId", "mainThreadId" FROM "public"."Session"
            WHERE "archivedAt" IS NOT NULL
              AND "id" IN (SELECT a."sessionId" FROM "public"."InboxEntry" a
                WHERE a."consumedSeq" IS NULL AND a."threadId" IS NULL
                  AND a."kind" = 'stop' AND a."payload" = ${ARCHIVE_STOP_PAYLOAD})
        ) s
        JOIN "public"."Lease" l ON l."sessionId" = s."id"
        LEFT JOIN "public"."User" u ON u."id" = s."userId"
        WHERE (l."holderHostId" IS NULL
            OR NOT EXISTS (SELECT 1 FROM pg_locks k
              WHERE k.locktype = 'advisory' AND k.granted AND k.mode = 'ExclusiveLock'
                AND k.database = (SELECT oid FROM pg_database WHERE datname = current_database())
                AND k.classid = ${PG_PRESENCE_LOCK_NAMESPACE}::oid
                AND k.objid = l."holderHostId"::oid AND k.objsubid = 2))
          AND (l."holderHostId" IS NOT NULL OR l."wantsHolder"
            OR EXISTS (SELECT 1 FROM "public"."InboxEntry" i
              WHERE i."sessionId" = s."id" AND i."consumedSeq" IS NULL
                AND i."threadId" IS NULL
                AND i."kind" NOT LIKE ${COMMAND_KIND_LIKE}
                AND i."kind" <> ${INBOX_KIND_RECORD}
                AND (i."kind" = 'stop' OR i."inboxId" > GREATEST(COALESCE((
                  SELECT (d."canonical"::jsonb ->> 'inboxHead')::int FROM "public"."Event" d
                  WHERE d."threadId" = s."mainThreadId" AND d."type" = 'idle-released'
                  ORDER BY d."seq" DESC LIMIT 1), 0), COALESCE((
                  SELECT (f."canonical"::jsonb ->> 'inboxHead')::int FROM "public"."Event" f
                  WHERE f."threadId" = s."mainThreadId" AND f."type" = 'workspace-prepare-failed'
                    AND NOT EXISTS (SELECT 1 FROM "public"."Event" p
                      WHERE p."threadId" = s."mainThreadId"
                        AND p."type" IN ('workspace-prepared', 'user-said'))
                  ORDER BY f."seq" DESC LIMIT 1), 0), COALESCE((
                  SELECT (g."canonical"::jsonb ->> 'inboxHead')::int FROM "public"."Event" g
                  WHERE g."threadId" = s."mainThreadId" AND g."type" = 'session-start-failed'
                    AND NOT EXISTS (SELECT 1 FROM "public"."Event" q
                      WHERE q."threadId" = s."mainThreadId" AND q."seq" > g."seq"
                        AND q."type" IN ('user-said', 'assistant-said', 'workspace-prepared',
                          'workspace-prepare-failed', 'run-failed', 'session-start-retried',
                          'workspace-attempt-started'))
                  ORDER BY g."seq" DESC LIMIT 1), 0))))
            OR EXISTS (SELECT 1 FROM "public"."InboxEntry" c
              WHERE c."sessionId" = s."id" AND c."consumedSeq" IS NULL
                AND c."threadId" IS NOT NULL
                AND EXISTS (SELECT 1 FROM "public"."Event" ce WHERE ce."threadId" = c."threadId"))
            OR NOT EXISTS (SELECT 1 FROM "public"."Event" e
              WHERE e."threadId" = s."mainThreadId"
                AND e."type" IN ('workspace-prepared', 'user-said', 'workspace-prepare-failed',
                  'session-start-failed')))
          AND COALESCE(u."active", true)`.returnsRow({
    id: 'pg/text@1',
    epoch: 'pg/int4@1',
    createdAt: 'pg/timestamptz-date@1',
    retryAfter: { codecId: 'pg/timestamptz-date@1', nullable: true },
  })

export type ClaimCandidates = {
  sessionIds: string[]
  leases: Lease[]
  nextRetryAt: string | null
}

export const claimCandidatesIn = async (params: {
  tx: Tx
  now: string
  limit: number
}): Promise<ClaimCandidates> => {
  const rows = await params.tx.query(
    params.tx.raw.sql`WITH n AS MATERIALIZED (${needingHolderIn(params.tx)}),
        due AS (SELECT n."id" AS "id", l."epoch" AS "epoch", l."attempts" AS "attempts",
            l."holderHostId" AS "holderHostId", l."wantsHolder" AS "wantsHolder",
            l."retryAfter" AS "retryAfter", l."holdUntil" AS "holdUntil" FROM n
          JOIN "public"."Lease" l ON l."sessionId" = n."id" AND l."epoch" = n."epoch"
          WHERE n."retryAfter" IS NULL OR n."retryAfter" <= ${params.now}::timestamptz
          ORDER BY n."createdAt" ASC, n."id" ASC
          LIMIT ${params.limit}
          FOR UPDATE OF l SKIP LOCKED)
        SELECT 'due' AS "kind", due."id" AS "id", due."epoch" AS "epoch", due."attempts" AS "attempts",
          due."holderHostId" AS "holderHostId", due."wantsHolder" AS "wantsHolder",
          due."retryAfter" AS "retryAfter", due."holdUntil" AS "holdUntil",
          NULL::timestamptz AS "at" FROM due
        UNION ALL
        SELECT 'next' AS "kind", NULL AS "id", NULL::int AS "epoch", NULL::int AS "attempts",
          NULL::int AS "holderHostId", NULL::boolean AS "wantsHolder",
          NULL::timestamptz AS "retryAfter", NULL::timestamptz AS "holdUntil",
          min(n."retryAfter") AS "at" FROM n
          WHERE n."retryAfter" > ${params.now}::timestamptz`
      .returnsRow({
        kind: 'pg/text@1',
        id: { codecId: 'pg/text@1', nullable: true },
        epoch: { codecId: 'pg/int4@1', nullable: true },
        attempts: { codecId: 'pg/int4@1', nullable: true },
        holderHostId: { codecId: 'pg/int4@1', nullable: true },
        wantsHolder: { codecId: 'pg/bool@1', nullable: true },
        retryAfter: { codecId: 'pg/timestamptz-date@1', nullable: true },
        holdUntil: { codecId: 'pg/timestamptz-date@1', nullable: true },
        at: { codecId: 'pg/timestamptz-date@1', nullable: true },
      })
      .build(),
  )
  const leases: Lease[] = []
  let nextRetryAt: string | null = null
  for (const row of rows) {
    if (row.kind === 'next') nextRetryAt = row.at?.toISOString() ?? null
    if (row.kind !== 'due' || row.id === null || row.epoch === null) continue
    leases.push(
      toLease({
        sessionId: row.id,
        epoch: row.epoch,
        holderHostId: row.holderHostId,
        wantsHolder: row.wantsHolder ?? false,
        attempts: row.attempts ?? 0,
        retryAfter: row.retryAfter,
        holdUntil: row.holdUntil,
      }),
    )
  }
  return { sessionIds: leases.map((lease) => lease.sessionId), leases, nextRetryAt }
}
