import type { ControlPlane, McpTaskRow, McpTaskUpdate } from '@dltech/atlas-control'
import {
  EMcpTaskEndReason,
  EMcpTaskOutcome,
  EMcpTaskStatus,
  MCP_TASK_POLL_BACKOFF_MS,
  messageOf,
  type McpTaskAnswer,
  type McpTaskLink,
} from '@dltech/atlas-core'
import {
  callResultOf,
  taskResultTextOf,
  type McpConfigPort,
  type McpTokenSource,
} from '@dltech/atlas-plugin-mcp/pod'
import type { LogPort } from '@dltech/atlas-observability'

import type { McpControlPort } from '../config/mcp-control'
import type { McpTaskLinkNotice } from './link-notice'

export type McpTaskCheckPlane = Pick<
  ControlPlane,
  'updateMcpTask' | 'finishMcpTask' | 'announceSession'
>

export type McpTaskCheckDeps = {
  plane: McpTaskCheckPlane
  config: McpConfigPort
  mcp: McpControlPort
  linkNotice?: McpTaskLinkNotice | undefined
  now: () => number
  sleep?: ((ms: number) => Promise<void>) | undefined
  log?: LogPort | undefined
}

export type Check = {
  deps: McpTaskCheckDeps
  task: McpTaskRow
  owner: string
  token: McpTokenSource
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
}): Promise<boolean> => {
  const written = await args.check.deps.plane.updateMcpTask({
    id: args.check.task.id,
    leaseOwner: args.check.owner,
    ...args.update,
  })
  if (!written || !args.announce) return written
  try {
    await args.check.deps.plane.announceSession({ sessionId: args.check.task.sessionId })
  } catch (error) {
    warnOf({ check: args.check, message: `announcing failed: ${messageOf(error)}` })
  }
  return written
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

const sameLink = (left: McpTaskLink, right: McpTaskLink | null): boolean =>
  left.key === right?.key && left.url === right.url && left.message === right.message

export const deferOf = async (args: {
  check: Check
  nowMs: number
  status?: EMcpTaskStatus | undefined
  statusMessage: string | undefined
  pollIntervalMs?: number | undefined
  unknownSince?: string | null | undefined
  link?: McpTaskLink | undefined
}): Promise<boolean> => {
  const task = args.check.task
  const changed =
    (args.status !== undefined && args.status !== task.status) ||
    (args.statusMessage ?? null) !== task.statusMessage ||
    (args.link !== undefined && !sameLink(args.link, task.link))
  return await writeOf({
    check: args.check,
    announce: changed,
    update: {
      ...(args.status === undefined ? {} : { status: args.status }),
      statusMessage: args.statusMessage ?? null,
      ...(args.link === undefined ? {} : { link: args.link }),
      ...(args.pollIntervalMs === undefined ? {} : { pollIntervalMs: args.pollIntervalMs }),
      nextPollAt: atOf(args.nowMs, args.pollIntervalMs ?? MCP_TASK_POLL_BACKOFF_MS),
      claimedPollAt: task.nextPollAt,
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

const FINISH_RETRY_DELAYS_MS = [250, 1_000, 3_000]

const finishedOf = async (args: {
  check: Check
  ending: Parameters<McpTaskCheckPlane['finishMcpTask']>[0]
}): Promise<void> => {
  for (const delayMs of FINISH_RETRY_DELAYS_MS) {
    try {
      await args.check.deps.plane.finishMcpTask(args.ending)
      return
    } catch (error) {
      warnOf({ check: args.check, message: `saving an ending failed: ${messageOf(error)}` })
      await (args.check.deps.sleep ?? Bun.sleep)(delayMs)
    }
  }
  await args.check.deps.plane.finishMcpTask(args.ending)
}

export const finishOf = async (args: {
  check: Check
  outcome: EMcpTaskOutcome
  reason: EMcpTaskEndReason | undefined
  text: string
}): Promise<void> => {
  await finishedOf({
    check: args.check,
    ending: {
      taskId: args.check.task.id,
      leaseOwner: args.check.owner,
      outcome: args.outcome,
      text: args.text,
      ...(args.reason === undefined ? {} : { reason: args.reason }),
    },
  })
}
