import {
  EMcpTaskEndReason,
  EMcpTaskOutcome,
  EMcpTaskStatus,
  INBOX_KIND_EVENT,
  inboxEventPayloadOf,
  jsonValueSchema,
  mcpTaskEndingTextOf,
  toThreadId,
  type JsonValue,
  type McpTaskAnswer,
} from '@dltech/atlas-core'
import type { SessionMcpTask } from '@dltech/atlas-protocol'

import { postIn } from './inbox-ops'
import type { McpTaskRow } from './mcp-task-port'
import type { ControlSessionRow, ControlTx } from './port'

const discoverOf = (value: unknown): JsonValue | null => {
  const parsed = jsonValueSchema.safeParse(value)
  return parsed.success ? parsed.data : null
}

export type StartMcpTaskArgs = {
  tx: ControlTx
  sessionId: string
  threadId: string
  toolCallId: string
  server: string
  serverUrl: string
  tool: string
  serverTaskId: string
  discover: unknown
  pollIntervalMs: number
  at: string
}

export const startMcpTaskIn = async (
  args: StartMcpTaskArgs,
): Promise<{ task: McpTaskRow; existed: boolean }> => {
  const held = await args.tx.findOpenMcpTask({
    sessionId: args.sessionId,
    serverTaskId: args.serverTaskId,
  })
  if (held !== undefined) return { task: held, existed: true }
  const task = await args.tx.insertMcpTask({
    sessionId: args.sessionId,
    threadId: args.threadId,
    toolCallId: args.toolCallId,
    server: args.server,
    serverUrl: args.serverUrl,
    tool: args.tool,
    serverTaskId: args.serverTaskId,
    discover: discoverOf(args.discover),
    status: EMcpTaskStatus.Working,
    statusMessage: null,
    startedAt: args.at,
    pollIntervalMs: args.pollIntervalMs,
    nextPollAt: args.at,
  })
  await args.tx.announce({ sessionId: args.sessionId })
  return { task, existed: false }
}

const threadFieldOf = (args: {
  session: ControlSessionRow
  threadId: string
}): { threadId?: ReturnType<typeof toThreadId> } =>
  args.threadId === args.session.mainThreadId ? {} : { threadId: toThreadId(args.threadId) }

export const finishMcpTaskIn = async (args: {
  tx: ControlTx
  session: ControlSessionRow
  task: McpTaskRow
  outcome: EMcpTaskOutcome
  text: string
  reason?: EMcpTaskEndReason | undefined
  answer?: McpTaskAnswer | undefined
  resultFailed?: boolean | undefined
  leaseOwner?: string | undefined
  at: string
}): Promise<boolean> => {
  const ended = await args.tx.endMcpTask({
    id: args.task.id,
    leaseOwner: args.leaseOwner,
    endedAt: args.at,
    outcome: args.outcome,
  })
  if (!ended) return false
  const text =
    args.text.trim() === ''
      ? mcpTaskEndingTextOf({
          outcome: args.outcome,
          reason: args.reason,
          server: args.task.server,
          answer: args.answer,
          resultText: undefined,
          resultFailed: args.resultFailed,
        })
      : args.text
  await postIn({
    tx: args.tx,
    sessionId: args.task.sessionId,
    kind: INBOX_KIND_EVENT,
    payload: inboxEventPayloadOf({
      event: {
        type: 'mcp-task-ended',
        server: args.task.server,
        tool: args.task.tool,
        taskId: args.task.serverTaskId,
        toolCallId: args.task.toolCallId,
        startedAt: args.task.startedAt,
        outcome: args.outcome,
        text,
      },
      clientId: `mcp-task-ended:${args.task.id}`,
    }),
    at: args.at,
    ...threadFieldOf({ session: args.session, threadId: args.task.threadId }),
  })
  return true
}

const stoppedTextOf = (server: string): string =>
  mcpTaskEndingTextOf({
    outcome: EMcpTaskOutcome.Stopped,
    reason: undefined,
    server,
    answer: undefined,
    resultText: undefined,
  })

export const stopMcpTaskIn = async (args: {
  tx: ControlTx
  session: ControlSessionRow
  taskId: string
  at: string
}): Promise<{ stopped: boolean }> => {
  const task = await args.tx.readMcpTask({ id: args.taskId })
  if (task === undefined || task.sessionId !== args.session.sessionId) return { stopped: false }
  if (task.endedAt !== null) return { stopped: false }
  const stopped = await finishMcpTaskIn({
    tx: args.tx,
    session: args.session,
    task,
    outcome: EMcpTaskOutcome.Stopped,
    text: stoppedTextOf(task.server),
    at: args.at,
  })
  if (!stopped) return { stopped: false }
  await args.tx.requestMcpTaskCancel({ id: task.id, at: args.at })
  return { stopped: true }
}

export const endOpenMcpTasksIn = async (args: {
  tx: ControlTx
  sessionId: string
  at: string
}): Promise<number> => {
  const ended = await args.tx.endSessionMcpTasks({
    sessionId: args.sessionId,
    endedAt: args.at,
    outcome: EMcpTaskOutcome.Stopped,
  })
  return ended.length
}

export const mcpTasksOf = async (args: {
  tx: ControlTx
  sessionId: string
}): Promise<SessionMcpTask[]> => {
  const rows = await args.tx.readSessionMcpTasks(args.sessionId)
  return rows.map((row) => ({
    id: row.id,
    threadId: row.threadId,
    toolCallId: row.toolCallId,
    server: row.server,
    tool: row.tool,
    status: row.status,
    ...(row.statusMessage === null ? {} : { statusMessage: row.statusMessage }),
    startedAt: row.startedAt,
  }))
}
