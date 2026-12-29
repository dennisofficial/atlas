import {
  MCP_TASK_CANCEL_GIVE_UP_MS,
  sentMcpTaskLinkAnswersOf,
  type McpTaskLinkAnswer,
} from '@dltech/atlas-core'

import type { McpTaskDraft, McpTaskRow, McpTaskUpdate } from '../../mcp-task-port'
import type { MemoryTxScope } from './memory-tx-scope'

const copyOf = (row: McpTaskRow): McpTaskRow => ({ ...row })

const openOf = (scope: MemoryTxScope): McpTaskRow[] =>
  [...scope.state.mcpTasks.values()].filter((row) => row.endedAt === null)

export const findOpenMcpTaskIn = (params: {
  scope: MemoryTxScope
  sessionId: string
  server: string
  serverTaskId: string
}): McpTaskRow | undefined => {
  const held = openOf(params.scope).filter(
    (row) =>
      row.sessionId === params.sessionId &&
      row.server === params.server &&
      row.serverTaskId === params.serverTaskId,
  )
  const row = held.sort((left, right) => right.startedAt.localeCompare(left.startedAt))[0]
  return row === undefined ? undefined : copyOf(row)
}

export const insertMcpTaskIn = (params: {
  scope: MemoryTxScope
  row: McpTaskDraft
}): McpTaskRow => {
  const row: McpTaskRow = {
    ...params.row,
    id: crypto.randomUUID(),
    links: [],
    linkAnswers: [],
    leaseOwner: null,
    leaseUntil: null,
    unknownSince: null,
    cancelPending: false,
    endedAt: null,
    outcome: null,
  }
  params.scope.state.mcpTasks.set(row.id, copyOf(row))
  return row
}

export const readMcpTaskIn = (params: {
  scope: MemoryTxScope
  id: string
}): McpTaskRow | undefined => {
  const row = params.scope.state.mcpTasks.get(params.id)
  return row === undefined ? undefined : copyOf(row)
}

export const readSessionMcpTasksIn = (params: {
  scope: MemoryTxScope
  sessionId: string
}): McpTaskRow[] =>
  openOf(params.scope)
    .filter((row) => row.sessionId === params.sessionId)
    .sort((left, right) => left.startedAt.localeCompare(right.startedAt))
    .map(copyOf)

const dueOf = (params: { row: McpTaskRow; now: string }): boolean => {
  const row = params.row
  if (row.nextPollAt > params.now) return false
  if (row.endedAt === null) return true
  return (
    row.cancelPending &&
    Date.parse(row.endedAt) > Date.parse(params.now) - MCP_TASK_CANCEL_GIVE_UP_MS
  )
}

const claimable = (params: { row: McpTaskRow; now: string }): boolean =>
  dueOf(params) && (params.row.leaseUntil === null || params.row.leaseUntil < params.now)

export const claimMcpTasksIn = (params: {
  scope: MemoryTxScope
  owner: string
  now: string
  leaseUntil: string
  limit: number
}): McpTaskRow[] => {
  if (params.limit <= 0) return []
  const due = [...params.scope.state.mcpTasks.values()]
    .filter((row) => claimable({ row, now: params.now }))
    .sort((left, right) => left.nextPollAt.localeCompare(right.nextPollAt))
    .slice(0, params.limit)
  return due.map((row) => {
    const claimed: McpTaskRow = { ...row, leaseOwner: params.owner, leaseUntil: params.leaseUntil }
    params.scope.state.mcpTasks.set(row.id, claimed)
    return copyOf(claimed)
  })
}

export const updateMcpTaskIn = (params: {
  scope: MemoryTxScope
  update: McpTaskUpdate
}): boolean => {
  const { update } = params
  const held = params.scope.state.mcpTasks.get(update.id)
  if (held === undefined || held.leaseOwner !== update.leaseOwner) return false
  const moved = update.claimedPollAt !== undefined && held.nextPollAt !== update.claimedPollAt
  const next: McpTaskRow = {
    ...held,
    ...(update.status === undefined ? {} : { status: update.status }),
    ...(update.statusMessage === undefined ? {} : { statusMessage: update.statusMessage }),
    ...(update.links === undefined ? {} : { links: update.links }),
    ...(update.sentLinkKeys === undefined
      ? {}
      : {
          linkAnswers: sentMcpTaskLinkAnswersOf({
            answers: held.linkAnswers,
            keys: update.sentLinkKeys,
          }),
        }),
    ...(update.pollIntervalMs === undefined ? {} : { pollIntervalMs: update.pollIntervalMs }),
    ...(update.nextPollAt === undefined || moved ? {} : { nextPollAt: update.nextPollAt }),
    ...(update.unknownSince === undefined ? {} : { unknownSince: update.unknownSince }),
    ...(update.cancelPending === undefined ? {} : { cancelPending: update.cancelPending }),
    ...(update.releaseLease === true ? { leaseOwner: null, leaseUntil: null } : {}),
  }
  params.scope.state.mcpTasks.set(update.id, next)
  return true
}

export const endMcpTaskIn = (params: {
  scope: MemoryTxScope
  id: string
  leaseOwner?: string | undefined
  endedAt: string
  outcome: McpTaskRow['outcome']
}): boolean => {
  const held = params.scope.state.mcpTasks.get(params.id)
  if (held === undefined || held.endedAt !== null) return false
  if (params.leaseOwner !== undefined && held.leaseOwner !== params.leaseOwner) return false
  params.scope.state.mcpTasks.set(params.id, {
    ...held,
    endedAt: params.endedAt,
    outcome: params.outcome,
    leaseOwner: null,
    leaseUntil: null,
    cancelPending: false,
  })
  return true
}

export const endSessionMcpTasksIn = (params: {
  scope: MemoryTxScope
  sessionId: string
  endedAt: string
  outcome: McpTaskRow['outcome']
}): McpTaskRow[] => {
  const open = openOf(params.scope).filter((row) => row.sessionId === params.sessionId)
  return open.map((row) => {
    const ended: McpTaskRow = {
      ...row,
      endedAt: params.endedAt,
      outcome: params.outcome,
      leaseOwner: null,
      leaseUntil: null,
      cancelPending: true,
      nextPollAt: params.endedAt,
    }
    params.scope.state.mcpTasks.set(row.id, ended)
    return copyOf(ended)
  })
}

export const releaseMcpTasksIn = (params: { scope: MemoryTxScope; owner: string }): void => {
  for (const [id, row] of params.scope.state.mcpTasks) {
    if (row.leaseOwner !== params.owner) continue
    params.scope.state.mcpTasks.set(id, { ...row, leaseOwner: null, leaseUntil: null })
  }
}

export const requestMcpTaskCancelIn = (params: {
  scope: MemoryTxScope
  id: string
  at: string
}): void => {
  const held = params.scope.state.mcpTasks.get(params.id)
  if (held === undefined) return
  params.scope.state.mcpTasks.set(params.id, {
    ...held,
    cancelPending: true,
    nextPollAt: params.at,
  })
}

export const answerMcpTaskLinkIn = (params: {
  scope: MemoryTxScope
  id: string
  answer: McpTaskLinkAnswer
  at: string
}): void => {
  const held = params.scope.state.mcpTasks.get(params.id)
  if (held === undefined || held.endedAt !== null) return
  params.scope.state.mcpTasks.set(params.id, {
    ...held,
    linkAnswers: [...held.linkAnswers, params.answer],
    nextPollAt: params.at,
  })
}

export const nextMcpTaskPollAtIn = (params: {
  scope: MemoryTxScope
  now: string
}): string | undefined => {
  const upcoming = [...params.scope.state.mcpTasks.values()]
    .filter(
      (row) =>
        (row.endedAt === null ||
          (row.cancelPending &&
            Date.parse(row.endedAt) > Date.parse(params.now) - MCP_TASK_CANCEL_GIVE_UP_MS)) &&
        (row.leaseUntil === null || row.leaseUntil < params.now),
    )
    .sort((left, right) => left.nextPollAt.localeCompare(right.nextPollAt))
  return upcoming[0]?.nextPollAt
}
