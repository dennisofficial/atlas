import { EInputKind, EMcpTaskLinkAction, EMcpTaskStatus } from '@dltech/atlas-core'
import type { Tx } from '@dltech/atlas-db'
import { PG_PRESENCE_LOCK_NAMESPACE } from '@dltech/atlas-protocol'

const ISO_FORMAT = 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'

export type DigestViewScope = { tx: Tx; sessions: string }

export const stateForDigestColumn = (args: { tx: Tx }) =>
  args.tx.raw.sql`CASE WHEN v."digestAt" = v."updatedAt"
    THEN coalesce(v."digestState", v."state") ELSE v."state" END`.returnsRow({
    state: 'pg/text@1',
  })

export const scopeOfSessions = (args: {
  tx: Tx
  sessionIds: readonly string[]
}): DigestViewScope => ({
  tx: args.tx,
  sessions: JSON.stringify([...args.sessionIds]),
})

const threadsOfIdsColumn = (args: DigestViewScope & { threads: string }) =>
  args.tx.raw.sql`(SELECT coalesce(jsonb_agg(jsonb_build_object(
      'id', t."id", 'sessionId', t."sessionId", 'headSeq', t."headSeq",
      'headHash', t."headHash", 'visibility', t."visibility")), '[]'::jsonb)::text
    FROM "public"."Thread" t
    WHERE t."id" = ANY(ARRAY(SELECT jsonb_array_elements_text(${args.threads}::jsonb)))) AS "threads"`.returnsRow(
    { threads: 'pg/text@1' },
  )

export const threadsOfSessionsColumn = (args: DigestViewScope) =>
  args.tx.raw.sql`(SELECT coalesce(jsonb_agg(jsonb_build_object(
      'id', t."id", 'sessionId', t."sessionId", 'headSeq', t."headSeq",
      'headHash', t."headHash", 'visibility', t."visibility")), '[]'::jsonb)::text
    FROM "public"."Thread" t
    JOIN "public"."Session" s ON s."mainThreadId" = t."id"
    WHERE s."id" = ANY(ARRAY(SELECT jsonb_array_elements_text(${args.sessions}::jsonb)))) AS "threads"`.returnsRow(
    { threads: 'pg/text@1' },
  )

export const viewsColumn = (args: DigestViewScope) =>
  args.tx.raw.sql`(SELECT coalesce(jsonb_agg(jsonb_build_object(
      'sessionId', v."sessionId", 'threadId', v."threadId", 'atSeq', v."atSeq",
      'foldKey', v."foldKey", 'state', ${stateForDigestColumn(args)})), '[]'::jsonb)::text
    FROM "public"."SessionView" v
    WHERE v."sessionId" = ANY(ARRAY(SELECT jsonb_array_elements_text(${args.sessions}::jsonb)))) AS "views"`.returnsRow(
    { views: 'pg/text@1' },
  )

const leasesColumn = (args: DigestViewScope) =>
  args.tx.raw.sql`(SELECT coalesce(jsonb_agg(jsonb_build_object(
      'sessionId', l."sessionId", 'epoch', l."epoch", 'holderHostId', l."holderHostId",
      'wantsHolder', l."wantsHolder", 'attempts', l."attempts",
      'retryAfter', to_char(l."retryAfter" AT TIME ZONE 'UTC', ${ISO_FORMAT}))),
      '[]'::jsonb)::text
    FROM "public"."Lease" l
    WHERE l."sessionId" = ANY(ARRAY(SELECT jsonb_array_elements_text(${args.sessions}::jsonb)))) AS "leases"`.returnsRow(
    { leases: 'pg/text@1' },
  )

export const liveSessionsColumn = (args: DigestViewScope) =>
  args.tx.raw.sql`(SELECT coalesce(jsonb_agg(l."sessionId"), '[]'::jsonb)::text
    FROM "public"."Lease" l
    WHERE l."sessionId" = ANY(ARRAY(SELECT jsonb_array_elements_text(${args.sessions}::jsonb)))
      AND l."holderHostId" IS NOT NULL
      AND EXISTS (
        SELECT 1 FROM pg_locks
        WHERE locktype = 'advisory' AND granted AND mode = 'ExclusiveLock'
          AND database = (SELECT oid FROM pg_database WHERE datname = current_database())
          AND classid = ${PG_PRESENCE_LOCK_NAMESPACE}::oid AND objid = l."holderHostId"::oid
          AND objsubid = 2)) AS "liveSessionIds"`.returnsRow({ liveSessionIds: 'pg/text@1' })

export const queuedSinceColumn = (args: DigestViewScope) =>
  args.tx.raw.sql`(SELECT coalesce(jsonb_agg(jsonb_build_object(
      'sessionId', q."sessionId",
      'postedAt', to_char(q."postedAt" AT TIME ZONE 'UTC', ${ISO_FORMAT}))), '[]'::jsonb)::text
    FROM (
      SELECT DISTINCT ON (i."sessionId") i."sessionId", i."postedAt"
        FROM "public"."InboxEntry" i
        WHERE i."sessionId" = ANY(ARRAY(SELECT jsonb_array_elements_text(${args.sessions}::jsonb)))
          AND i."consumedSeq" IS NULL AND i."kind" = ${EInputKind.Message}
          AND i."threadId" IS NULL
        ORDER BY i."sessionId", i."inboxId" ASC) q) AS "queuedSince"`.returnsRow({
    queuedSince: 'pg/text@1',
  })

export const openLinkSessionsColumn = (args: DigestViewScope) =>
  args.tx.raw.sql`(SELECT coalesce(jsonb_agg(DISTINCT m."sessionId"), '[]'::jsonb)::text
    FROM "public"."McpTask" m
    WHERE m."sessionId" = ANY(ARRAY(SELECT jsonb_array_elements_text(${args.sessions}::jsonb)))
      AND m."endedAt" IS NULL AND m."status" = ${EMcpTaskStatus.InputRequired}
      AND EXISTS (
        SELECT 1 FROM jsonb_array_elements(
          CASE jsonb_typeof(m."link") WHEN 'array' THEN m."link" ELSE '[]'::jsonb END) AS asked(item)
        WHERE NOT coalesce(m."linkAnswer" @> jsonb_build_array(jsonb_build_object(
          'key', asked.item -> 'key', 'action', ${EMcpTaskLinkAction.Decline}::text)), false)))
    AS "openLinkSessionIds"`.returnsRow({ openLinkSessionIds: 'pg/text@1' })

const branchesColumn = (args: DigestViewScope) =>
  args.tx.raw.sql`(SELECT coalesce(jsonb_agg(jsonb_build_object(
      'sessionId', b."sessionId", 'headRepo', b."headRepo", 'branch', b."branch",
      'firstSeenSeq', b."firstSeenSeq",
      'firstSeenAt', to_char(b."firstSeenAt" AT TIME ZONE 'UTC', ${ISO_FORMAT}))),
      '[]'::jsonb)::text
    FROM "public"."SessionBranch" b
    WHERE b."sessionId" = ANY(ARRAY(SELECT jsonb_array_elements_text(${args.sessions}::jsonb)))) AS "branches"`.returnsRow(
    { branches: 'pg/text@1' },
  )

const subscriptionsColumn = (args: DigestViewScope) =>
  args.tx.raw.sql`(SELECT coalesce(jsonb_agg(jsonb_build_object(
      'sessionId', p."sessionId", 'repo', p."repoFullName", 'number', p."prNumber")),
      '[]'::jsonb)::text
    FROM "public"."SessionPullRequest" p
    WHERE p."sessionId" = ANY(ARRAY(SELECT jsonb_array_elements_text(${args.sessions}::jsonb))))
    AS "subscriptions"`.returnsRow({ subscriptions: 'pg/text@1' })

const prStatesColumn = (args: DigestViewScope) =>
  args.tx.raw.sql`(SELECT coalesce(jsonb_agg(DISTINCT element), '[]'::jsonb)::text
    FROM (
      SELECT (SELECT coalesce(jsonb_agg(jsonb_build_object(
          'repo', g."repoFullName", 'number', g."prNumber", 'title', g."title",
          'state', g."state", 'headSha', g."headSha", 'checksRunning', g."checksRunning",
          'checksPassed', g."checksPassed", 'checksFailed', g."checksFailed",
          'checksExpected', g."checksExpected", 'mergeQueued', g."mergeQueued",
          'autoMerge', g."autoMerge", 'mergeable', g."mergeable",
          'updatedAt', to_char(g."updatedAt" AT TIME ZONE 'UTC', ${ISO_FORMAT}),
          'closedAt', to_char(g."closedAt" AT TIME ZONE 'UTC', ${ISO_FORMAT}),
          'mergedAt', to_char(g."mergedAt" AT TIME ZONE 'UTC', ${ISO_FORMAT}),
          'headRepoFullName', g."headRepoFullName", 'headBranch', g."headBranch")),
          '[]'::jsonb)
        FROM "public"."GithubPrState" g
        WHERE g."headRepoFullName" = h."headRepo" AND g."headBranch" = h."branch") AS "states"
      FROM (SELECT DISTINCT b."headRepo", b."branch"
              FROM "public"."SessionBranch" b
              WHERE b."sessionId" = ANY(ARRAY(SELECT jsonb_array_elements_text(${args.sessions}::jsonb)))) h
      UNION ALL
      SELECT (SELECT coalesce(jsonb_agg(jsonb_build_object(
          'repo', g."repoFullName", 'number', g."prNumber", 'title', g."title",
          'state', g."state", 'headSha', g."headSha", 'checksRunning', g."checksRunning",
          'checksPassed', g."checksPassed", 'checksFailed', g."checksFailed",
          'checksExpected', g."checksExpected", 'mergeQueued', g."mergeQueued",
          'autoMerge', g."autoMerge", 'mergeable', g."mergeable",
          'updatedAt', to_char(g."updatedAt" AT TIME ZONE 'UTC', ${ISO_FORMAT}),
          'closedAt', to_char(g."closedAt" AT TIME ZONE 'UTC', ${ISO_FORMAT}),
          'mergedAt', to_char(g."mergedAt" AT TIME ZONE 'UTC', ${ISO_FORMAT}),
          'headRepoFullName', g."headRepoFullName", 'headBranch', g."headBranch")),
          '[]'::jsonb)
        FROM "public"."GithubPrState" g
        WHERE g."repoFullName" = n."repoFullName" AND g."prNumber" = n."prNumber") AS "states"
      FROM (SELECT DISTINCT lower(regexp_replace(p."repoFullName", '^github[.]com/', '', 'i'))
              AS "repoFullName", p."prNumber" AS "prNumber"
              FROM "public"."SessionPullRequest" p
              WHERE p."sessionId" = ANY(ARRAY(SELECT jsonb_array_elements_text(${args.sessions}::jsonb)))) n
    ) matched
    CROSS JOIN LATERAL jsonb_array_elements(matched."states") AS element)
    AS "prStates"`.returnsRow({ prStates: 'pg/text@1' })

export const digestFactsCodecs = {
  threads: 'pg/text@1',
  leases: 'pg/text@1',
  liveSessionIds: 'pg/text@1',
  openLinkSessionIds: 'pg/text@1',
  queuedSince: 'pg/text@1',
  branches: 'pg/text@1',
  subscriptions: 'pg/text@1',
  prStates: 'pg/text@1',
} as const

export const digestFactsColumns = (args: DigestViewScope & { threads: string }) =>
  args.tx.raw.sql`${threadsOfIdsColumn(args)},
      ${leasesColumn(args)},
      ${liveSessionsColumn(args)},
      ${openLinkSessionsColumn(args)},
      ${queuedSinceColumn(args)},
      ${branchesColumn(args)},
      ${subscriptionsColumn(args)},
      ${prStatesColumn(args)}`.returnsRow(digestFactsCodecs)

export const markReadFactsColumn = (args: { tx: Tx; sessionId: string }) =>
  args.tx.raw.sql`(SELECT jsonb_build_object(
      'mainThreadId', s."mainThreadId", 'readSeq', s."readSeq", 'lastTurnSeq', last."seq",
      'outcome', last."canonical"::jsonb ->> 'outcome',
      'by', last."canonical"::jsonb ->> 'by')::text
    FROM "public"."Session" s
    LEFT JOIN LATERAL (
      SELECT e."seq", e."canonical"
        FROM "public"."Event" e
        WHERE e."threadId" = s."mainThreadId" AND e."type" = 'turn-ended'
        ORDER BY e."seq" DESC LIMIT 1) last ON true
    WHERE s."id" = ${args.sessionId} AND s."deletedAt" IS NULL) AS "facts"`.returnsRow({
    facts: { codecId: 'pg/text@1', nullable: true },
  })
