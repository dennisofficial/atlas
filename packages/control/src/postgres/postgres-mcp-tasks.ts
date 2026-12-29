import type { Tx } from '@dltech/atlas-db'
import { and, or, type Row } from '@dltech/atlas-db'
import {
  MCP_TASK_CANCEL_GIVE_UP_MS,
  mcpTaskLinkAnswerSchema,
  mcpTaskLinkSchema,
  sentMcpTaskLinkAnswersOf,
  type EMcpTaskOutcome,
  type EMcpTaskStatus,
  type JsonValue,
  type McpTaskLinkAnswer,
} from '@dltech/atlas-core'

import type { McpTaskDraft, McpTaskRow, McpTaskUpdate } from '../mcp-task-port'

type Held = Row<'McpTask'>

const timeOf = (value: Date | null): string | null => (value === null ? null : value.toISOString())

const listOf = (stored: unknown): unknown[] => {
  if (stored === null) return []
  return Array.isArray(stored) ? stored : [stored]
}

const storedOf = <T>(list: T[]): T | T[] =>
  list.length === 1 && list[0] !== undefined ? list[0] : list

const toRow = (row: Held): McpTaskRow => ({
  id: row.id,
  sessionId: row.sessionId,
  threadId: row.threadId,
  toolCallId: row.toolCallId,
  server: row.server,
  serverUrl: row.serverUrl,
  tool: row.tool,
  serverTaskId: row.taskId,
  discover: row.discover === null ? null : (row.discover as JsonValue),
  status: row.status as EMcpTaskStatus,
  statusMessage: row.statusMessage,
  links: mcpTaskLinkSchema.array().catch([]).parse(listOf(row.link)),
  linkAnswers: mcpTaskLinkAnswerSchema.array().catch([]).parse(listOf(row.linkAnswer)),
  startedAt: row.startedAt.toISOString(),
  pollIntervalMs: row.pollIntervalMs,
  nextPollAt: row.nextPollAt.toISOString(),
  leaseOwner: row.leaseOwner,
  leaseUntil: timeOf(row.leaseUntil),
  unknownSince: timeOf(row.unknownSince),
  cancelPending: row.cancelPending,
  endedAt: timeOf(row.endedAt),
  outcome: row.outcome === null ? null : (row.outcome as EMcpTaskOutcome),
})

const timeOfText = (value: string | null): Date | null => (value === null ? null : new Date(value))

export const findOpenMcpTaskIn = async (params: {
  tx: Tx
  sessionId: string
  server: string
  serverTaskId: string
}): Promise<McpTaskRow | undefined> => {
  const row = await params.tx.orm.public.McpTask.where({
    sessionId: params.sessionId,
    server: params.server,
    taskId: params.serverTaskId,
    endedAt: null,
  })
    .orderBy((task) => task.startedAt.desc())
    .first()
  return row === null ? undefined : toRow(row)
}

export const insertMcpTaskIn = async (params: {
  tx: Tx
  row: McpTaskDraft
}): Promise<McpTaskRow> => {
  const { row } = params
  const created = await params.tx.orm.public.McpTask.create({
    sessionId: row.sessionId,
    threadId: row.threadId,
    toolCallId: row.toolCallId,
    server: row.server,
    serverUrl: row.serverUrl,
    tool: row.tool,
    taskId: row.serverTaskId,
    discover: row.discover,
    status: row.status,
    statusMessage: row.statusMessage,
    startedAt: new Date(row.startedAt),
    pollIntervalMs: row.pollIntervalMs,
    nextPollAt: new Date(row.nextPollAt),
  })
  return toRow(created)
}

export const lockMcpTaskIn = async (params: {
  tx: Tx
  id: string
}): Promise<McpTaskRow | undefined> => {
  const [row] = await params.tx.orm.public.McpTask.where({ id: params.id }).forUpdate().all()
  return row === undefined ? undefined : toRow(row)
}

export const readSessionMcpTasksIn = async (params: {
  tx: Tx
  sessionId: string
}): Promise<McpTaskRow[]> => {
  const rows = await params.tx.orm.public.McpTask.where({
    sessionId: params.sessionId,
    endedAt: null,
  })
    .orderBy((task) => task.startedAt.asc())
    .all()
  return rows.map(toRow)
}

export const claimMcpTasksIn = async (params: {
  tx: Tx
  owner: string
  now: string
  leaseUntil: string
  limit: number
}): Promise<McpTaskRow[]> => {
  const now = new Date(params.now)
  if (params.limit <= 0) return []
  const giveUpBefore = new Date(now.getTime() - MCP_TASK_CANCEL_GIVE_UP_MS)
  const due = await params.tx.orm.public.McpTask.where((task) =>
    and(
      or(
        and(task.endedAt.isNull(), task.nextPollAt.lte(now)),
        and(task.cancelPending.eq(true), task.nextPollAt.lte(now), task.endedAt.gt(giveUpBefore)),
      ),
      or(task.leaseUntil.isNull(), task.leaseUntil.lt(now)),
    ),
  )
    .orderBy((task) => task.nextPollAt.asc())
    .limit(params.limit)
    .forUpdate({ skipLocked: true })
    .all()
  if (due.length === 0) return []
  await params.tx.orm.public.McpTask.where((task) =>
    task.id.in(due.map((held) => held.id)),
  ).updateAndCount({ leaseOwner: params.owner, leaseUntil: new Date(params.leaseUntil) })
  return due.map((held) => ({
    ...toRow(held),
    leaseOwner: params.owner,
    leaseUntil: params.leaseUntil,
  }))
}

const sentAnswersIn = async (params: { tx: Tx; id: string; keys: readonly string[] }) => {
  const task = await lockMcpTaskIn(params)
  return storedOf(sentMcpTaskLinkAnswersOf({ answers: task?.linkAnswers ?? [], keys: params.keys }))
}

const movedPollIn = async (params: { tx: Tx; update: McpTaskUpdate }): Promise<boolean> => {
  const { id, leaseOwner, nextPollAt, claimedPollAt } = params.update
  if (nextPollAt === undefined || claimedPollAt === undefined) return false
  const kept = await params.tx.orm.public.McpTask.where({
    id,
    leaseOwner,
    nextPollAt: new Date(claimedPollAt),
  }).updateAndCount({ nextPollAt: new Date(nextPollAt) })
  return kept === 0
}

export const updateMcpTaskIn = async (params: {
  tx: Tx
  update: McpTaskUpdate
}): Promise<boolean> => {
  const { update } = params
  const moved = await movedPollIn(params)
  const changed = await params.tx.orm.public.McpTask.where({
    id: update.id,
    leaseOwner: update.leaseOwner,
  }).updateAndCount({
    ...(update.status === undefined ? {} : { status: update.status }),
    ...(update.statusMessage === undefined ? {} : { statusMessage: update.statusMessage }),
    ...(update.links === undefined ? {} : { link: storedOf(update.links) }),
    ...(update.sentLinkKeys === undefined
      ? {}
      : {
          linkAnswer: await sentAnswersIn({
            tx: params.tx,
            id: update.id,
            keys: update.sentLinkKeys,
          }),
        }),
    ...(update.pollIntervalMs === undefined ? {} : { pollIntervalMs: update.pollIntervalMs }),
    ...(update.nextPollAt === undefined || moved
      ? {}
      : { nextPollAt: new Date(update.nextPollAt) }),
    ...(update.unknownSince === undefined ? {} : { unknownSince: timeOfText(update.unknownSince) }),
    ...(update.cancelPending === undefined ? {} : { cancelPending: update.cancelPending }),
    ...(update.releaseLease === true ? { leaseOwner: null, leaseUntil: null } : {}),
  })
  return changed > 0
}

export const endMcpTaskIn = async (params: {
  tx: Tx
  id: string
  leaseOwner?: string | undefined
  endedAt: string
  outcome: EMcpTaskOutcome
}): Promise<boolean> => {
  const changed = await params.tx.orm.public.McpTask.where({
    id: params.id,
    endedAt: null,
    ...(params.leaseOwner === undefined ? {} : { leaseOwner: params.leaseOwner }),
  }).updateAndCount({
    endedAt: new Date(params.endedAt),
    outcome: params.outcome,
    leaseOwner: null,
    leaseUntil: null,
    cancelPending: false,
  })
  return changed > 0
}

export const endSessionMcpTasksIn = async (params: {
  tx: Tx
  sessionId: string
  endedAt: string
  outcome: EMcpTaskOutcome
}): Promise<McpTaskRow[]> => {
  const open = await params.tx.orm.public.McpTask.where({
    sessionId: params.sessionId,
    endedAt: null,
  }).all()
  if (open.length === 0) return []
  await params.tx.orm.public.McpTask.where((task) =>
    task.id.in(open.map((held) => held.id)),
  ).updateAndCount({
    endedAt: new Date(params.endedAt),
    outcome: params.outcome,
    leaseOwner: null,
    leaseUntil: null,
    cancelPending: true,
    nextPollAt: new Date(params.endedAt),
  })
  return open.map((held) => ({
    ...toRow(held),
    endedAt: params.endedAt,
    outcome: params.outcome,
    leaseOwner: null,
    leaseUntil: null,
    cancelPending: true,
    nextPollAt: params.endedAt,
  }))
}

export const releaseMcpTasksIn = async (params: { tx: Tx; owner: string }): Promise<void> => {
  await params.tx.orm.public.McpTask.where({ leaseOwner: params.owner }).updateAndCount({
    leaseOwner: null,
    leaseUntil: null,
  })
}

export const requestMcpTaskCancelIn = async (params: {
  tx: Tx
  id: string
  at: string
}): Promise<void> => {
  await params.tx.orm.public.McpTask.where({ id: params.id }).updateAndCount({
    cancelPending: true,
    nextPollAt: new Date(params.at),
  })
}

export const answerMcpTaskLinkIn = async (params: {
  tx: Tx
  id: string
  answers: McpTaskLinkAnswer[]
  at: string
}): Promise<void> => {
  await params.tx.orm.public.McpTask.where({ id: params.id, endedAt: null }).updateAndCount({
    linkAnswer: storedOf(params.answers),
    nextPollAt: new Date(params.at),
  })
}

export const nextMcpTaskPollAtIn = async (params: {
  tx: Tx
  now: string
}): Promise<string | undefined> => {
  const now = new Date(params.now)
  const giveUpBefore = new Date(now.getTime() - MCP_TASK_CANCEL_GIVE_UP_MS)
  const row = await params.tx.orm.public.McpTask.where((task) =>
    and(
      or(task.endedAt.isNull(), and(task.cancelPending.eq(true), task.endedAt.gt(giveUpBefore))),
      or(task.leaseUntil.isNull(), task.leaseUntil.lt(now)),
    ),
  )
    .orderBy((task) => task.nextPollAt.asc())
    .first()
  return row === null ? undefined : row.nextPollAt.toISOString()
}
