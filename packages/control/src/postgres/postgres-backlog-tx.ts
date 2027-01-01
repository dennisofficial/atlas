import {
  type BacklogEntry,
  type BacklogItem,
  type BacklogSeat,
  EBacklogState,
  normalizedPrRepo,
} from '@dltech/atlas-core'
import { lockAdvisoryXact, or, type Tx } from '@dltech/atlas-db'
import { PG_BACKLOG_CHANGED_CHANNEL } from '@dltech/atlas-protocol'

import {
  type BacklogFilter,
  type BacklogItemKey,
  type BacklogListParams,
  type BacklogNames,
  type BacklogTx,
  EBacklogOrder,
} from '../backlog-port'
import { fromBacklogItem, toBacklogEntry, toBacklogItem } from './postgres-backlog-rows'
import { likePatternOf } from './postgres-digests'

const LOCK_PREFIX = 'backlog:'

const filteredIn = (params: BacklogFilter & { tx: Tx }) => {
  const { projectId, states, routineId, closedSince, words } = params
  const inProject = params.tx.orm.public.BacklogItem.where({ projectId })
  const inStates =
    states === undefined ? inProject : inProject.where((item) => item.state.in([...states]))
  const ofRoutine = routineId === undefined ? inStates : inStates.where({ routineId })
  const closed =
    closedSince === undefined
      ? ofRoutine
      : ofRoutine.where((item) => item.closedAt.gte(new Date(closedSince)))
  return (words ?? [])
    .map(likePatternOf)
    .reduce(
      (query, word) =>
        query.where((item) =>
          or(
            item.title.ilike(word),
            item.problem.ilike(word),
            item.evidence.ilike(word),
            item.report.ilike(word),
            item.reason.ilike(word),
          ),
        ),
      closed,
    )
}

const listIn = async (params: BacklogListParams & { tx: Tx }): Promise<BacklogItem[]> => {
  const query = filteredIn(params)
  const ordered =
    params.order === EBacklogOrder.Rank
      ? query.orderBy([(item) => item.position.asc(), (item) => item.number.asc()])
      : query.orderBy([(item) => item.closedAt.desc(), (item) => item.number.desc()])
  const rows = await ordered.limit(params.limit).all()
  return rows.map(toBacklogItem)
}

const countIn = async (params: BacklogFilter & { tx: Tx }): Promise<number> => {
  const { total } = await filteredIn(params).aggregate((items) => ({ total: items.count() }))
  return total
}

const openDecisionsIn = async (params: {
  tx: Tx
  projectIds: readonly string[]
}): Promise<BacklogItem[]> => {
  if (params.projectIds.length === 0) return []
  const rows = await params.tx.orm.public.BacklogItem.where({ state: EBacklogState.NeedsDecision })
    .where((item) => item.projectId.in([...params.projectIds]))
    .all()
  return rows.map(toBacklogItem)
}

const nextNumberIn = async (params: { tx: Tx; projectId: string }): Promise<number> => {
  const last = await params.tx.orm.public.BacklogItem.where({ projectId: params.projectId })
    .select('number')
    .orderBy((item) => item.number.desc())
    .first()
  return (last?.number ?? 0) + 1
}

const heldByIn = async (params: {
  tx: Tx
  sessionIds: readonly string[]
}): Promise<BacklogItem[]> => {
  if (params.sessionIds.length === 0) return []
  const rows = await params.tx.orm.public.BacklogItem.where((item) =>
    item.sessionId.in([...params.sessionIds]),
  ).all()
  return rows.map(toBacklogItem)
}

const writeItemIn = async (params: { tx: Tx; item: BacklogItem }): Promise<void> => {
  const { projectId, number, ...fields } = fromBacklogItem(params.item)
  const changed = await params.tx.orm.public.BacklogItem.where({
    projectId,
    number,
  }).updateAndCount(fields)
  if (changed !== 1) throw new Error(`backlog item ${projectId}#${number} is missing`)
}

const writeSeatsIn = async (params: {
  tx: Tx
  projectId: string
  seats: readonly BacklogSeat[]
}): Promise<void> => {
  if (params.seats.length === 0) return
  const seats = JSON.stringify(params.seats)
  await params.tx.execute(
    params.tx.raw.sql`UPDATE "public"."BacklogItem" b SET "position" = s."position"
      FROM jsonb_to_recordset(${seats}::jsonb) AS s("number" int, "position" float8)
      WHERE b."projectId" = ${params.projectId} AND b."number" = s."number"`
      .affectedCount()
      .build(),
  )
}

const insertEntriesIn = async (
  params: BacklogItemKey & { tx: Tx; entries: readonly BacklogEntry[] },
): Promise<void> => {
  if (params.entries.length === 0) return
  await params.tx.orm.public.BacklogEntry.createAndCount(
    params.entries.map((entry) => ({
      ...entry,
      projectId: params.projectId,
      number: params.number,
      at: new Date(entry.at),
    })),
  )
}

const namesIn = async (params: {
  tx: Tx
  sessionIds: readonly string[]
  routineIds: readonly string[]
}): Promise<BacklogNames> => {
  const { tx, sessionIds, routineIds } = params
  const sessions =
    sessionIds.length === 0
      ? []
      : await tx.orm.public.Session.select('id', 'title')
          .where((session) => session.id.in([...sessionIds]))
          .all()
  const routines =
    routineIds.length === 0
      ? []
      : await tx.orm.public.Routine.select('id', 'name')
          .where((routine) => routine.id.in([...routineIds]))
          .all()
  return {
    sessions: new Map(sessions.map((session) => [session.id, session.title])),
    routines: new Map(routines.map((routine) => [routine.id, routine.name])),
  }
}

const announceBacklogIn = async (params: { tx: Tx; projectId: string }): Promise<void> => {
  const { tx, projectId } = params
  await tx.query(
    tx.raw.sql`SELECT (pg_notify(${PG_BACKLOG_CHANGED_CHANNEL}, json_build_object(
        'userId', p."ownerUserId", 'projectId', p."id")::text) IS NULL)::text AS "sent"
      FROM "public"."Project" p WHERE p."id" = ${projectId}`
      .returnsRow({ sent: 'pg/text@1' })
      .build(),
  )
}

export const backlogTxOf = (tx: Tx): BacklogTx => ({
  async lockBacklog(projectId) {
    await lockAdvisoryXact({ tx, key: `${LOCK_PREFIX}${projectId}` })
  },
  async nextBacklogNumber(projectId) {
    return nextNumberIn({ tx, projectId })
  },
  async readBacklogItem({ projectId, number }) {
    const row = await tx.orm.public.BacklogItem.first({ projectId, number })
    return row === null ? undefined : toBacklogItem(row)
  },
  async listBacklogItems(params) {
    return listIn({ tx, ...params })
  },
  async countBacklogItems(params) {
    return countIn({ tx, ...params })
  },
  async openBacklogDecisions(projectIds) {
    return openDecisionsIn({ tx, projectIds })
  },
  async backlogItemsHeldBy(sessionIds) {
    return heldByIn({ tx, sessionIds })
  },
  async backlogItemsOfPullRequest({ repo, number }) {
    const rows = await tx.orm.public.BacklogItem.where({
      prRepo: normalizedPrRepo(repo),
      prNumber: number,
    }).all()
    return rows.map(toBacklogItem)
  },
  async insertBacklogItem(item) {
    await tx.orm.public.BacklogItem.create(fromBacklogItem(item))
  },
  async writeBacklogItem(item) {
    await writeItemIn({ tx, item })
  },
  async writeBacklogSeats(params) {
    await writeSeatsIn({ tx, ...params })
  },
  async insertBacklogEntries(params) {
    await insertEntriesIn({ tx, ...params })
  },
  async readBacklogEntries({ projectId, number }) {
    const rows = await tx.orm.public.BacklogEntry.where({ projectId, number })
      .orderBy((entry) => entry.id.asc())
      .all()
    return rows.map(toBacklogEntry)
  },
  async readBacklogNames(params) {
    return namesIn({ tx, ...params })
  },
  async readBacklogLimit(projectId) {
    const row = await tx.orm.public.Project.select('backlogLimit').first({ id: projectId })
    return row?.backlogLimit ?? null
  },
  async announceBacklog(projectId) {
    await announceBacklogIn({ tx, projectId })
  },
})
