import { type BacklogItem, EBacklogState } from '@dltech/atlas-core'
import { and, or, type Tx } from '@dltech/atlas-db'

import type { FactoryBacklogCounts, FactoryTx } from '../factory-port'
import type { RoutineRow, RoutineRunRow } from '../routine-rows'
import { toBacklogItem } from './postgres-backlog-rows'
import { toRoutineRow, toRoutineRunRow } from './postgres-rows'

type FactoryReads = Pick<
  FactoryTx,
  | 'listFactoryRoutines'
  | 'latestRoutineRuns'
  | 'readMainThreads'
  | 'factoryBacklogCounts'
  | 'oldestBacklogDecisions'
>

const routinesIn = async (params: {
  tx: Tx
  projectIds: readonly string[]
}): Promise<RoutineRow[]> => {
  if (params.projectIds.length === 0) return []
  const rows = await params.tx.orm.public.Routine.where((routine) =>
    routine.projectId.in([...params.projectIds]),
  )
    .where((routine) => routine.jobKind.isNotNull())
    .orderBy([(routine) => routine.createdAt.asc(), (routine) => routine.name.asc()])
    .all()
  return rows.map(toRoutineRow)
}

const latestRunsIn = async (params: {
  tx: Tx
  routineIds: readonly string[]
}): Promise<RoutineRunRow[]> => {
  const { tx, routineIds } = params
  if (routineIds.length === 0) return []
  const latest = await tx.query(
    tx.raw
      .sql`SELECT run."id" FROM jsonb_array_elements_text(${JSON.stringify(routineIds)}::jsonb) AS job(id)
      CROSS JOIN LATERAL (SELECT r."id" FROM "public"."RoutineRun" r
        WHERE r."routineId" = job.id AND r."outcome" IN ('started', 'failed')
        ORDER BY r."at" DESC, r."id" DESC LIMIT 1) AS run`
      .returnsRow({ id: 'pg/text@1' })
      .build(),
  )
  if (latest.length === 0) return []
  const rows = await tx.orm.public.RoutineRun.where((run) =>
    run.id.in(latest.map((row) => row.id)),
  ).all()
  return rows.map(toRoutineRunRow)
}

const mainThreadsIn = async (params: {
  tx: Tx
  sessionIds: readonly string[]
}): Promise<ReadonlyMap<string, string>> => {
  if (params.sessionIds.length === 0) return new Map()
  const rows = await params.tx.orm.public.Session.select('id', 'mainThreadId')
    .where((session) => session.id.in([...params.sessionIds]))
    .all()
  return new Map(rows.map((row) => [row.id, row.mainThreadId]))
}

const backlogCountsIn = async (params: {
  tx: Tx
  projectIds: readonly string[]
  shippedSince: string
}): Promise<ReadonlyMap<string, FactoryBacklogCounts>> => {
  const { tx, projectIds, shippedSince } = params
  if (projectIds.length === 0) return new Map()
  const rows = await tx.query(
    tx.raw.sql`SELECT "projectId",
        (count(*) FILTER (WHERE "state" = ${EBacklogState.Shipped}
          AND "closedAt" >= ${shippedSince}::timestamptz))::int4 AS "shipped",
        (count(*) FILTER (WHERE "state" = ${EBacklogState.InReview}))::int4 AS "inReview",
        (count(*) FILTER (WHERE "state" = ${EBacklogState.NeedsDecision}))::int4 AS "decisions"
      FROM "public"."BacklogItem"
      WHERE "projectId" IN (SELECT jsonb_array_elements_text(${JSON.stringify(projectIds)}::jsonb))
      GROUP BY "projectId"`
      .returnsRow({
        projectId: 'pg/text@1',
        shipped: 'pg/int4@1',
        inReview: 'pg/int4@1',
        decisions: 'pg/int4@1',
      })
      .build(),
  )
  return new Map(rows.map(({ projectId, ...counts }) => [projectId, counts]))
}

const oldestDecisionsIn = async (params: {
  tx: Tx
  projectIds: readonly string[]
  limit: number
}): Promise<BacklogItem[]> => {
  const { tx, projectIds, limit } = params
  if (projectIds.length === 0) return []
  const keys = await tx.query(
    tx.raw.sql`SELECT "projectId", "number" FROM "public"."BacklogItem"
      WHERE "state" = ${EBacklogState.NeedsDecision}
        AND "projectId" IN (SELECT jsonb_array_elements_text(${JSON.stringify(projectIds)}::jsonb))
      ORDER BY "decision"->>'askedAt' ASC NULLS FIRST, "projectId", "number"
      LIMIT ${limit}`
      .returnsRow({ projectId: 'pg/text@1', number: 'pg/int4@1' })
      .build(),
  )
  if (keys.length === 0) return []
  const rows = await tx.orm.public.BacklogItem.where((item) =>
    or(...keys.map((key) => and(item.projectId.eq(key.projectId), item.number.eq(key.number)))),
  ).all()
  const found = new Map(rows.map((row) => [`${row.projectId}#${row.number}`, toBacklogItem(row)]))
  return keys.flatMap((key) => found.get(`${key.projectId}#${key.number}`) ?? [])
}

export const factoryReadsOf = (tx: Tx): FactoryReads => ({
  async listFactoryRoutines(projectIds) {
    return routinesIn({ tx, projectIds })
  },
  async latestRoutineRuns(routineIds) {
    return latestRunsIn({ tx, routineIds })
  },
  async readMainThreads(sessionIds) {
    return mainThreadsIn({ tx, sessionIds })
  },
  async factoryBacklogCounts(params) {
    return backlogCountsIn({ tx, ...params })
  },
  async oldestBacklogDecisions(params) {
    return oldestDecisionsIn({ tx, ...params })
  },
})
