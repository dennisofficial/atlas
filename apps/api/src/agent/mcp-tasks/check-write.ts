import type { ControlPlane, McpTaskRow, McpTaskUpdate } from '@dltech/atlas-control'
import {
  EMcpTaskEndReason,
  EMcpTaskOutcome,
  EMcpTaskStatus,
  MCP_TASK_POLL_BACKOFF_MS,
  messageOf,
  type McpTaskAnswer,
} from '@dltech/atlas-core'
import { callResultOf, taskResultTextOf, type McpConfigPort } from '@dltech/atlas-plugin-mcp/pod'
import type { McpToken } from '@dltech/atlas-plugin-sdk'
import type { LogPort } from '@dltech/atlas-observability'

import type { McpControlPort } from '../config/mcp-control'

export type McpTaskCheckPlane = Pick<
  ControlPlane,
  'updateMcpTask' | 'finishMcpTask' | 'announceSession'
>

export type McpTaskCheckDeps = {
  plane: McpTaskCheckPlane
  config: McpConfigPort
  mcp: McpControlPort
  now: () => number
  log?: LogPort | undefined
}

export type Check = {
  deps: McpTaskCheckDeps
  task: McpTaskRow
  owner: string
  token: McpToken
  headers: Readonly<Record<string, string>> | undefined
}

export const atOf = (nowMs: number, offsetMs: number): string =>
  new Date(nowMs + offsetMs).toISOString()

export const warnOf = (args: { check: Check; message: string }): void => {
  args.check.deps.log?.warn({ source: 'mcp-task', message: args.message })
}

export const writeOf = async (args: {
  check: Check
  update: Omit<McpTaskUpdate, 'id' | 'leaseOwner'>
  announce: boolean
}): Promise<void> => {
  const written = await args.check.deps.plane.updateMcpTask({
    id: args.check.task.id,
    leaseOwner: args.check.owner,
    ...args.update,
  })
  if (!written || !args.announce) return
  try {
    await args.check.deps.plane.announceSession({ sessionId: args.check.task.sessionId })
  } catch (error) {
    warnOf({ check: args.check, message: `announcing failed: ${messageOf(error)}` })
  }
}

export const releaseOf = async (args: {
  check: Check
  nextPollAt: string
  cancelPending?: boolean
}): Promise<void> => {
  await writeOf({
    check: args.check,
    announce: false,
    update: {
      nextPollAt: args.nextPollAt,
      ...(args.cancelPending === undefined ? {} : { cancelPending: args.cancelPending }),
      releaseLease: true,
    },
  })
}

export const deferOf = async (args: {
  check: Check
  nowMs: number
  status?: EMcpTaskStatus | undefined
  statusMessage: string | undefined
  pollIntervalMs?: number | undefined
  unknownSince?: string | null | undefined
}): Promise<void> => {
  const task = args.check.task
  const changed =
    (args.status !== undefined && args.status !== task.status) ||
    (args.statusMessage ?? null) !== task.statusMessage
  await writeOf({
    check: args.check,
    announce: changed,
    update: {
      ...(args.status === undefined ? {} : { status: args.status }),
      statusMessage: args.statusMessage ?? null,
      ...(args.pollIntervalMs === undefined ? {} : { pollIntervalMs: args.pollIntervalMs }),
      nextPollAt: atOf(args.nowMs, args.pollIntervalMs ?? MCP_TASK_POLL_BACKOFF_MS),
      ...(args.unknownSince === undefined ? {} : { unknownSince: args.unknownSince }),
      releaseLease: true,
    },
  })
}

export const renderedOf = (
  answer: McpTaskAnswer,
): { resultText: string; resultFailed: boolean } | undefined => {
  if (answer.status !== EMcpTaskStatus.Completed) return undefined
  const result = callResultOf(answer.result)
  return { resultText: taskResultTextOf(result), resultFailed: result.isError === true }
}

export const finishOf = async (args: {
  check: Check
  outcome: EMcpTaskOutcome
  reason: EMcpTaskEndReason | undefined
  text: string
}): Promise<void> => {
  await args.check.deps.plane.finishMcpTask({
    taskId: args.check.task.id,
    leaseOwner: args.check.owner,
    outcome: args.outcome,
    text: args.text,
    ...(args.reason === undefined ? {} : { reason: args.reason }),
  })
}
