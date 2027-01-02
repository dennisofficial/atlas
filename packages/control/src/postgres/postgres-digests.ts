import {
  ETurnEndedBy,
  ETurnOutcome,
  publisherOf,
  turnNotifySchema,
  type TurnNotify,
} from '@dltech/atlas-core'
import type { Tx } from '@dltech/atlas-db'
import { z } from 'zod'

import type { MarkReadFacts, SessionDigestRow, SessionListParams, SessionTurnEnding } from '../port'
import { iso } from './postgres-rows'

export const FIRST_MESSAGE_CHARS = 400

const EPOCH_ISO = '1970-01-01T00:00:00.000Z'

export const likePatternOf = (search: string): string => `%${search.replace(/[\\%_]/g, '\\$&')}%`

const TURN_OUTCOME = z.enum(ETurnOutcome)

const TURN_ENDED_BY = z.enum(ETurnEndedBy)

export const lastTurnSeqOf = (args: {
  seq: number | null
  outcome: string | null
  by: string | null
}): number | null =>
  TURN_OUTCOME.safeParse(args.outcome).success && TURN_ENDED_BY.safeParse(args.by).success
    ? args.seq
    : null

const notifyOf = (text: string | null): TurnNotify | undefined => {
  if (text === null) return undefined
  const parsed = turnNotifySchema.safeParse(JSON.parse(text))
  return parsed.success ? parsed.data : undefined
}

const turnEndingOf = (row: {
  lastTurnSeq: number | null
  lastTurnOutcome: string | null
  lastTurnBy: string | null
  lastTurnAt: Date | null
  lastTurnNotify: string | null
}): SessionTurnEnding | null => {
  if (row.lastTurnSeq === null) return null
  const outcome = TURN_OUTCOME.safeParse(row.lastTurnOutcome)
  const by = TURN_ENDED_BY.safeParse(row.lastTurnBy)
  if (!outcome.success || !by.success) return null
  const notify = notifyOf(row.lastTurnNotify)
  return {
    seq: row.lastTurnSeq,
    outcome: outcome.data,
    by: by.data,
    ...(row.lastTurnAt === null ? {} : { at: iso(row.lastTurnAt) }),
    ...(notify === undefined ? {} : { notify }),
  }
}

export const sessionDigestsIn = async (
  params: { tx: Tx } & SessionListParams,
): Promise<{ rows: SessionDigestRow[]; now: string | null }> => {
  const anyProject = params.projectId == null
  const projectId = params.projectId ?? ''
  const anySession = params.sessionId === undefined
  const sessionId = params.sessionId ?? ''
  const anySpawner = params.spawnedBySessionId === undefined
  const spawnedBySessionId = params.spawnedBySessionId ?? ''
  const anyArchived = params.archivedOnly !== true
  const anyLive = params.liveOnly !== true
  const anySearch = params.search === undefined || params.search.length === 0
  const search = likePatternOf(params.search ?? '')
  const wantsFirstMessageText = !anySearch || params.includeFirstMessageText === true
  const anyAfter = params.after === undefined
  const afterCreatedAt = params.after?.createdAt ?? EPOCH_ISO
  const afterId = params.after?.sessionId ?? ''
  const rowsIn = await params.tx.query(
    params.tx.raw
      .sql`SELECT s."id", s."userId", s."projectId", s."title", s."mainThreadId", s."createdAt", s."archivedAt",
        s."deletedAt", s."modelRef", s."modelEffort", s."modelFast",
        s."credentialSource", s."sandboxInstanceId", s."sandboxStatus", s."sandboxStatusAt",
        s."sandboxStatusReason",
        s."spawnedBySessionId", s."nested",
        s."podSessionId", s."podDesiredVcpus", s."podDesiredMemoryGb", s."podDesiredDiskGb",
        s."podSizeGeneration",
        s."podActualVcpus", s."podActualMemoryGb",
        s."podAppliedGeneration", s."podResizeError", s."podWaitingSince",
        s."podParkedAt", s."podParkError", s."routineId", s."publisher", s."readSeq",
        (SELECT e."at" FROM "public"."Event" e
          WHERE e."threadId" = s."mainThreadId" ORDER BY e."seq" DESC LIMIT 1) AS "lastEventAt",
        COALESCE((SELECT MAX(e."seq") FROM "public"."Event" e
          WHERE e."threadId" = s."mainThreadId" AND e."type" = 'assistant-said'), 0) AS "lastAssistantSeq",
        COALESCE((SELECT MAX(e."seq") FROM "public"."Event" e
          WHERE e."threadId" = s."mainThreadId"), 0) AS "headSeq",
        last."seq" AS "lastTurnSeq",
        last."canonical" ->> 'outcome' AS "lastTurnOutcome",
        last."canonical" ->> 'by' AS "lastTurnBy",
        last."at" AS "lastTurnAt",
        last."canonical" ->> 'notify' AS "lastTurnNotify",
        first."text" AS "firstMessageText", first."postedAt" AS "firstMessageAt",
        clock_timestamp() AS "now"
      FROM "public"."Session" s
      LEFT JOIN LATERAL (
        SELECT e."seq", e."at", e."canonical"::jsonb AS "canonical"
          FROM "public"."Event" e
          WHERE e."threadId" = s."mainThreadId" AND e."type" = 'turn-ended'
          ORDER BY e."seq" DESC LIMIT 1
      ) last ON true
      LEFT JOIN LATERAL (
        SELECT CASE WHEN s."title" IS NULL OR ${wantsFirstMessageText}::boolean
            THEN left(i."payload"::jsonb ->> 'text', ${FIRST_MESSAGE_CHARS}) END AS "text", i."postedAt"
          FROM "public"."InboxEntry" i
          WHERE i."sessionId" = s."id" AND i."kind" = 'message'
          ORDER BY i."inboxId" ASC LIMIT 1
      ) first ON true
      WHERE s."userId" = ${params.userId}
        AND (s."deletedAt" IS NULL OR (${params.includeExpiredArchives === true}::boolean AND s."archivedAt" IS NOT NULL))
        AND (${anyProject}::boolean OR s."projectId" = ${projectId})
        AND (${anySession}::boolean OR s."id" = ${sessionId})
        AND (${anySpawner}::boolean OR s."spawnedBySessionId" = ${spawnedBySessionId})
        AND (${anyArchived}::boolean OR s."archivedAt" IS NOT NULL)
        AND (${anyLive}::boolean OR s."archivedAt" IS NULL)
        AND (${anySearch}::boolean OR s."title" ILIKE ${search} OR first."text" ILIKE ${search})
        AND (${anyAfter}::boolean
          OR (s."createdAt", s."id") < (${afterCreatedAt}::timestamptz, ${afterId}::text))
      ORDER BY s."createdAt" DESC, s."id" DESC
      LIMIT ${params.limit}`
      .returnsRow({
        id: 'pg/text@1',
        userId: 'pg/text@1',
        projectId: { codecId: 'pg/text@1', nullable: true },
        title: { codecId: 'pg/text@1', nullable: true },
        mainThreadId: 'pg/text@1',
        createdAt: 'pg/timestamptz-date@1',
        archivedAt: { codecId: 'pg/timestamptz-date@1', nullable: true },
        deletedAt: { codecId: 'pg/timestamptz-date@1', nullable: true },
        modelRef: 'pg/text@1',
        modelEffort: 'pg/text@1',
        modelFast: 'pg/bool@1',
        credentialSource: 'pg/text@1',
        sandboxInstanceId: { codecId: 'pg/text@1', nullable: true },
        sandboxStatus: { codecId: 'pg/text@1', nullable: true },
        sandboxStatusAt: { codecId: 'pg/timestamptz-date@1', nullable: true },
        sandboxStatusReason: { codecId: 'pg/text@1', nullable: true },
        spawnedBySessionId: { codecId: 'pg/text@1', nullable: true },
        nested: 'pg/bool@1',
        podSessionId: { codecId: 'pg/text@1', nullable: true },
        podDesiredVcpus: { codecId: 'pg/int4@1', nullable: true },
        podDesiredMemoryGb: { codecId: 'pg/int4@1', nullable: true },
        podDesiredDiskGb: { codecId: 'pg/int4@1', nullable: true },
        podSizeGeneration: 'pg/int4@1',
        podActualVcpus: { codecId: 'pg/int4@1', nullable: true },
        podActualMemoryGb: { codecId: 'pg/int4@1', nullable: true },
        podAppliedGeneration: { codecId: 'pg/int4@1', nullable: true },
        podResizeError: { codecId: 'pg/text@1', nullable: true },
        podWaitingSince: { codecId: 'pg/timestamptz-date@1', nullable: true },
        podParkedAt: { codecId: 'pg/timestamptz-date@1', nullable: true },
        podParkError: { codecId: 'pg/text@1', nullable: true },
        routineId: { codecId: 'pg/text@1', nullable: true },
        publisher: 'pg/text@1',
        readSeq: { codecId: 'pg/int4@1', nullable: true },
        lastEventAt: { codecId: 'pg/timestamptz-date@1', nullable: true },
        lastAssistantSeq: 'pg/int4@1',
        headSeq: 'pg/int4@1',
        lastTurnSeq: { codecId: 'pg/int4@1', nullable: true },
        lastTurnOutcome: { codecId: 'pg/text@1', nullable: true },
        lastTurnBy: { codecId: 'pg/text@1', nullable: true },
        lastTurnAt: { codecId: 'pg/timestamptz-date@1', nullable: true },
        lastTurnNotify: { codecId: 'pg/text@1', nullable: true },
        firstMessageText: { codecId: 'pg/text@1', nullable: true },
        firstMessageAt: { codecId: 'pg/timestamptz-date@1', nullable: true },
        now: 'pg/timestamptz-date@1',
      })
      .build(),
  )
  const rows = rowsIn.map((row) => ({
    sessionId: row.id,
    userId: row.userId,
    projectId: row.projectId,
    title: row.title,
    mainThreadId: row.mainThreadId,
    createdAt: iso(row.createdAt),
    archivedAt: row.archivedAt === null ? null : iso(row.archivedAt),
    deletedAt: row.deletedAt === null ? null : iso(row.deletedAt),
    modelRef: row.modelRef,
    modelEffort: row.modelEffort,
    modelFast: row.modelFast,
    credentialSource: row.credentialSource,
    sandboxInstanceId: row.sandboxInstanceId,
    sandboxStatus: row.sandboxStatus,
    sandboxStatusAt: row.sandboxStatusAt === null ? null : iso(row.sandboxStatusAt),
    sandboxStatusReason: row.sandboxStatusReason,
    spawnedBySessionId: row.spawnedBySessionId,
    nested: row.nested,
    podSessionId: row.podSessionId,
    podDesiredVcpus: row.podDesiredVcpus,
    podDesiredMemoryGb: row.podDesiredMemoryGb,
    podDesiredDiskGb: row.podDesiredDiskGb,
    podSizeGeneration: row.podSizeGeneration,
    podActualVcpus: row.podActualVcpus,
    podActualMemoryGb: row.podActualMemoryGb,
    podAppliedGeneration: row.podAppliedGeneration,
    podResizeError: row.podResizeError,
    podWaitingSince: row.podWaitingSince === null ? null : iso(row.podWaitingSince),
    podParkedAt: row.podParkedAt === null ? null : iso(row.podParkedAt),
    podParkError: row.podParkError,
    routineId: row.routineId,
    publisher: publisherOf(row.publisher),
    readSeq: row.readSeq,
    lastEventAt: row.lastEventAt === null ? null : iso(row.lastEventAt),
    lastAssistantSeq: row.lastAssistantSeq,
    headSeq: row.headSeq,
    lastTurn: turnEndingOf(row),
    firstMessageText: row.firstMessageText,
    firstMessageAt: row.firstMessageAt === null ? null : iso(row.firstMessageAt),
  }))
  const first = rowsIn[0]
  return { rows, now: first === undefined ? null : iso(first.now) }
}

export const markReadFactsIn = async (params: {
  tx: Tx
  sessionId: string
}): Promise<MarkReadFacts | undefined> => {
  const [row] = await params.tx.query(
    params.tx.raw.sql`SELECT s."mainThreadId", s."readSeq", last."seq" AS "lastTurnSeq",
        last."canonical" ->> 'outcome' AS "outcome", last."canonical" ->> 'by' AS "by"
      FROM "public"."Session" s
      LEFT JOIN LATERAL (
        SELECT e."seq", e."canonical"::jsonb AS "canonical"
          FROM "public"."Event" e
          WHERE e."threadId" = s."mainThreadId" AND e."type" = 'turn-ended'
          ORDER BY e."seq" DESC LIMIT 1
      ) last ON true
      WHERE s."id" = ${params.sessionId} AND s."deletedAt" IS NULL`
      .returnsRow({
        mainThreadId: 'pg/text@1',
        readSeq: { codecId: 'pg/int4@1', nullable: true },
        lastTurnSeq: { codecId: 'pg/int4@1', nullable: true },
        outcome: { codecId: 'pg/text@1', nullable: true },
        by: { codecId: 'pg/text@1', nullable: true },
      })
      .build(),
  )
  if (row === undefined) return undefined
  return {
    mainThreadId: row.mainThreadId,
    readSeq: row.readSeq,
    lastTurnSeq: lastTurnSeqOf({ seq: row.lastTurnSeq, outcome: row.outcome, by: row.by }),
  }
}
