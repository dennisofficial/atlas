import { EInputKind, type Lease } from '@dltech/atlas-core'
import type { Tx } from '@dltech/atlas-db'
import { PG_PRESENCE_LOCK_NAMESPACE } from '@dltech/atlas-protocol'
import { z } from 'zod'

import type {
  DigestViewRows,
  PrStateRow,
  SessionBranchRow,
  SessionPullRequestRow,
  SessionViewRow,
} from '../port'
import { trackedPullRequestsOf } from '../tracked-pull-requests'
import { toThreadRow } from './postgres-rows'

const threadSchema = z.object({
  id: z.string(),
  sessionId: z.string(),
  headSeq: z.number(),
  headHash: z.string(),
  visibility: z.string(),
})

const viewSchema: z.ZodType<SessionViewRow> = z.object({
  sessionId: z.string(),
  threadId: z.string(),
  atSeq: z.number(),
  foldKey: z.string().nullable(),
  state: z.string(),
})

const leaseSchema: z.ZodType<Lease> = z.object({
  sessionId: z.string(),
  epoch: z.number(),
  holderHostId: z.number().nullable(),
  wantsHolder: z.boolean(),
  attempts: z.number(),
  retryAfter: z.string().nullable(),
})

const queuedSchema = z.object({ sessionId: z.string(), postedAt: z.string() })

const branchSchema: z.ZodType<SessionBranchRow> = z.object({
  sessionId: z.string(),
  headRepo: z.string(),
  branch: z.string(),
  firstSeenSeq: z.number(),
  firstSeenAt: z.string().nullable(),
})

const subscriptionSchema: z.ZodType<SessionPullRequestRow> = z.object({
  sessionId: z.string(),
  repo: z.string(),
  number: z.number(),
})

const prStateSchema: z.ZodType<PrStateRow> = z.object({
  repo: z.string(),
  number: z.number(),
  title: z.string(),
  state: z.string(),
  headSha: z.string(),
  checksRunning: z.number(),
  checksPassed: z.number(),
  checksFailed: z.number(),
  checksExpected: z.number(),
  mergeQueued: z.boolean(),
  autoMerge: z.boolean(),
  mergeable: z.boolean().nullable(),
  updatedAt: z.string(),
  closedAt: z.string().nullable(),
  mergedAt: z.string().nullable(),
  headRepoFullName: z.string().nullable(),
  headBranch: z.string(),
})

const ISO_FORMAT = 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'

const emptyRows = (): DigestViewRows => ({
  threads: [],
  views: [],
  leases: [],
  liveSessionIds: new Set(),
  queuedSince: new Map(),
  pullRequests: [],
})

export const readDigestViewsIn = async (params: {
  tx: Tx
  sessionIds: readonly string[]
  threadIds: readonly string[]
}): Promise<DigestViewRows> => {
  if (params.sessionIds.length === 0) return emptyRows()
  const sessions = JSON.stringify([...params.sessionIds])
  const threads = JSON.stringify([...params.threadIds])
  const [row] = await params.tx.query(
    params.tx.raw.sql`SELECT
      (SELECT coalesce(jsonb_agg(jsonb_build_object(
          'id', t."id", 'sessionId', t."sessionId", 'headSeq', t."headSeq",
          'headHash', t."headHash", 'visibility', t."visibility")), '[]'::jsonb)::text
        FROM "public"."Thread" t
        WHERE t."id" IN (SELECT jsonb_array_elements_text(${threads}::jsonb))) AS "threads",
      (SELECT coalesce(jsonb_agg(jsonb_build_object(
          'sessionId', v."sessionId", 'threadId', v."threadId", 'atSeq', v."atSeq",
          'foldKey', v."foldKey", 'state', v."state")), '[]'::jsonb)::text
        FROM "public"."SessionView" v
        WHERE v."sessionId" IN (SELECT jsonb_array_elements_text(${sessions}::jsonb))) AS "views",
      (SELECT coalesce(jsonb_agg(jsonb_build_object(
          'sessionId', l."sessionId", 'epoch', l."epoch", 'holderHostId', l."holderHostId",
          'wantsHolder', l."wantsHolder", 'attempts', l."attempts",
          'retryAfter', to_char(l."retryAfter" AT TIME ZONE 'UTC', ${ISO_FORMAT}))),
          '[]'::jsonb)::text
        FROM "public"."Lease" l
        WHERE l."sessionId" IN (SELECT jsonb_array_elements_text(${sessions}::jsonb))) AS "leases",
      (SELECT coalesce(jsonb_agg(l."sessionId"), '[]'::jsonb)::text
        FROM "public"."Lease" l
        WHERE l."sessionId" IN (SELECT jsonb_array_elements_text(${sessions}::jsonb))
          AND l."holderHostId" IS NOT NULL
          AND EXISTS (
            SELECT 1 FROM pg_locks
            WHERE locktype = 'advisory' AND granted AND mode = 'ExclusiveLock'
              AND database = (SELECT oid FROM pg_database WHERE datname = current_database())
              AND classid = ${PG_PRESENCE_LOCK_NAMESPACE}::oid AND objid = l."holderHostId"::oid
              AND objsubid = 2)) AS "liveSessionIds",
      (SELECT coalesce(jsonb_agg(jsonb_build_object(
          'sessionId', q."sessionId",
          'postedAt', to_char(q."postedAt" AT TIME ZONE 'UTC', ${ISO_FORMAT}))), '[]'::jsonb)::text
        FROM (
          SELECT DISTINCT ON (i."sessionId") i."sessionId", i."postedAt"
            FROM "public"."InboxEntry" i
            WHERE i."sessionId" IN (SELECT jsonb_array_elements_text(${sessions}::jsonb))
              AND i."consumedSeq" IS NULL AND i."kind" = ${EInputKind.Message}
              AND i."threadId" IS NULL
            ORDER BY i."sessionId", i."inboxId" ASC) q) AS "queuedSince",
      (SELECT coalesce(jsonb_agg(jsonb_build_object(
          'sessionId', b."sessionId", 'headRepo', b."headRepo", 'branch', b."branch",
          'firstSeenSeq', b."firstSeenSeq",
          'firstSeenAt', to_char(b."firstSeenAt" AT TIME ZONE 'UTC', ${ISO_FORMAT}))),
          '[]'::jsonb)::text
        FROM "public"."SessionBranch" b
        WHERE b."sessionId" IN (SELECT jsonb_array_elements_text(${sessions}::jsonb))) AS "branches",
      (SELECT coalesce(jsonb_agg(jsonb_build_object(
          'sessionId', p."sessionId", 'repo', p."repoFullName", 'number', p."prNumber")),
          '[]'::jsonb)::text
        FROM "public"."SessionPullRequest" p
        WHERE p."sessionId" IN (SELECT jsonb_array_elements_text(${sessions}::jsonb)))
        AS "subscriptions",
      (SELECT coalesce(jsonb_agg(DISTINCT element), '[]'::jsonb)::text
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
                  WHERE b."sessionId" IN (SELECT jsonb_array_elements_text(${sessions}::jsonb))) h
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
                  WHERE p."sessionId" IN (SELECT jsonb_array_elements_text(${sessions}::jsonb))) n
        ) matched
        CROSS JOIN LATERAL jsonb_array_elements(matched."states") AS element)
        AS "prStates"`
      .returnsRow({
        threads: 'pg/text@1',
        views: 'pg/text@1',
        leases: 'pg/text@1',
        liveSessionIds: 'pg/text@1',
        queuedSince: 'pg/text@1',
        branches: 'pg/text@1',
        subscriptions: 'pg/text@1',
        prStates: 'pg/text@1',
      })
      .build(),
  )
  if (row === undefined) return emptyRows()
  const branches = z.array(branchSchema).parse(JSON.parse(row.branches))
  const subscriptions = z.array(subscriptionSchema).parse(JSON.parse(row.subscriptions))
  const prStates = z.array(prStateSchema).parse(JSON.parse(row.prStates))
  return {
    threads: z.array(threadSchema).parse(JSON.parse(row.threads)).map(toThreadRow),
    views: z.array(viewSchema).parse(JSON.parse(row.views)),
    leases: z.array(leaseSchema).parse(JSON.parse(row.leases)),
    liveSessionIds: new Set(z.array(z.string()).parse(JSON.parse(row.liveSessionIds))),
    queuedSince: new Map(
      z
        .array(queuedSchema)
        .parse(JSON.parse(row.queuedSince))
        .map((entry) => [entry.sessionId, entry.postedAt]),
    ),
    pullRequests: trackedPullRequestsOf({ branches, subscriptions, states: prStates }),
  }
}
