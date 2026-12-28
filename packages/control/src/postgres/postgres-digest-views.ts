import type { Lease } from '@dltech/atlas-core'
import type { Tx } from '@dltech/atlas-db'
import { z } from 'zod'

import type {
  DigestViewRows,
  MarkReadViews,
  PrStateRow,
  SessionBranchRow,
  SessionPullRequestRow,
  SessionViewRow,
  ThreadRow,
} from '../port'
import { trackedPullRequestsOf } from '../tracked-pull-requests'
import {
  digestFactsCodecs,
  digestFactsColumns,
  liveSessionsColumn,
  markReadFactsColumn,
  openLinkSessionsColumn,
  queuedSinceColumn,
  scopeOfSessions,
  stateForDigestColumn,
  threadsOfSessionsColumn,
  viewsColumn,
} from './postgres-digest-view-sql'
import { lastTurnSeqOf } from './postgres-digests'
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

const factsSchema = z.object({
  mainThreadId: z.string(),
  readSeq: z.number().nullable(),
  lastTurnSeq: z.number().nullable(),
  outcome: z.string().nullable(),
  by: z.string().nullable(),
})

const emptyRows = (): DigestViewRows => ({
  threads: [],
  views: [],
  leases: [],
  liveSessionIds: new Set(),
  openLinkSessionIds: new Set(),
  queuedSince: new Map(),
  pullRequests: [],
})

const threadsOf = (rows: string): ThreadRow[] =>
  z.array(threadSchema).parse(JSON.parse(rows)).map(toThreadRow)

const viewsOf = (rows: string): SessionViewRow[] => z.array(viewSchema).parse(JSON.parse(rows))

const queuedOf = (rows: string): Map<string, string> =>
  new Map(
    z
      .array(queuedSchema)
      .parse(JSON.parse(rows))
      .map((entry) => [entry.sessionId, entry.postedAt]),
  )

const idSetOf = (rows: string): Set<string> => new Set(z.array(z.string()).parse(JSON.parse(rows)))

const rowsOf = (args: {
  columns: Record<keyof typeof digestFactsCodecs, string>
  views: SessionViewRow[]
}): DigestViewRows => {
  const rows = args.columns
  const branches = z.array(branchSchema).parse(JSON.parse(rows.branches))
  const subscriptions = z.array(subscriptionSchema).parse(JSON.parse(rows.subscriptions))
  const prStates = z.array(prStateSchema).parse(JSON.parse(rows.prStates))
  return {
    threads: threadsOf(rows.threads),
    views: args.views,
    leases: z.array(leaseSchema).parse(JSON.parse(rows.leases)),
    liveSessionIds: idSetOf(rows.liveSessionIds),
    openLinkSessionIds: idSetOf(rows.openLinkSessionIds),
    queuedSince: queuedOf(rows.queuedSince),
    pullRequests: trackedPullRequestsOf({ branches, subscriptions, states: prStates }),
  }
}

const nullableText = { codecId: 'pg/text@1', nullable: true } as const

export const readDigestViewsIn = async (params: {
  tx: Tx
  sessionIds: readonly string[]
  threadIds: readonly string[]
}): Promise<DigestViewRows> => {
  const { tx, sessionIds, threadIds } = params
  if (sessionIds.length === 0) return emptyRows()
  const scope = scopeOfSessions(params)
  const facts = digestFactsColumns({ ...scope, threads: JSON.stringify(threadIds) })
  const [sessionId] = sessionIds
  if (sessionIds.length === 1 && sessionId !== undefined) {
    const [row] = await tx.query(
      tx.raw.sql`SELECT ${facts},
          v."sessionId", v."threadId", v."atSeq", v."foldKey", ${stateForDigestColumn({ tx })} AS "state"
        FROM (VALUES (${sessionId}::text)) AS requested(id)
        LEFT JOIN "public"."SessionView" v ON v."sessionId" = requested.id`
        .returnsRow({
          ...digestFactsCodecs,
          sessionId: nullableText,
          threadId: nullableText,
          atSeq: { codecId: 'pg/int4@1', nullable: true },
          foldKey: nullableText,
          state: nullableText,
        })
        .build(),
    )
    if (row === undefined) return emptyRows()
    return rowsOf({ columns: row, views: row.sessionId === null ? [] : [viewSchema.parse(row)] })
  }
  const [row] = await tx.query(
    tx.raw.sql`SELECT ${facts}, ${viewsColumn(scope)}`
      .returnsRow({ ...digestFactsCodecs, views: 'pg/text@1' })
      .build(),
  )
  if (row === undefined) return emptyRows()
  return rowsOf({ columns: row, views: viewsOf(row.views) })
}

export const readMarkReadViewsIn = async (params: {
  tx: Tx
  sessionId: string
}): Promise<MarkReadViews | undefined> => {
  const scope = scopeOfSessions({ tx: params.tx, sessionIds: [params.sessionId] })
  const [row] = await params.tx.query(
    params.tx.raw.sql`SELECT
      ${threadsOfSessionsColumn(scope)},
      ${viewsColumn(scope)},
      ${liveSessionsColumn(scope)},
      ${openLinkSessionsColumn(scope)},
      ${queuedSinceColumn(scope)},
      ${markReadFactsColumn({ tx: params.tx, sessionId: params.sessionId })}`
      .returnsRow({
        threads: 'pg/text@1',
        views: 'pg/text@1',
        liveSessionIds: 'pg/text@1',
        openLinkSessionIds: 'pg/text@1',
        queuedSince: 'pg/text@1',
        facts: { codecId: 'pg/text@1', nullable: true },
      })
      .build(),
  )
  if (row === undefined || row.facts === null) return undefined
  const facts = factsSchema.parse(JSON.parse(row.facts))
  return {
    facts: {
      mainThreadId: facts.mainThreadId,
      readSeq: facts.readSeq,
      lastTurnSeq: lastTurnSeqOf({ seq: facts.lastTurnSeq, outcome: facts.outcome, by: facts.by }),
    },
    thread: threadsOf(row.threads)[0],
    view: viewsOf(row.views)[0],
    live: idSetOf(row.liveSessionIds).has(params.sessionId),
    openLink: idSetOf(row.openLinkSessionIds).has(params.sessionId),
    queuedSince: queuedOf(row.queuedSince).get(params.sessionId) ?? null,
  }
}
