import type { ControlPlane, McpTaskRow, McpTaskUpdate } from '@dltech/atlas-control'
import {
  EMcpTaskEndReason,
  EMcpTaskOutcome,
  EMcpTaskStatus,
  MCP_TASK_POLL_BACKOFF_MS,
  decideMcpTaskCheck,
  mcpTaskEndingTextOf,
  messageOf,
  type McpTaskAnswer,
} from '@dltech/atlas-core'
import {
  callResultOf,
  loadMcpConfig,
  modernCancelOf,
  modernTaskOf,
  taskResultTextOf,
  type McpConfigPort,
} from '@dltech/atlas-plugin-mcp/pod'
import { EMcpToken, type McpToken } from '@dltech/atlas-plugin-sdk'
import type { LogPort } from '@dltech/atlas-observability'

import type { McpControlPort } from '../config/mcp-control'
import { sameServerUrl } from '../mcp-oauth/seal'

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

type Check = {
  deps: McpTaskCheckDeps
  task: McpTaskRow
  owner: string
  token: McpToken
  headers: Readonly<Record<string, string>> | undefined
}

const signInMessageOf = (server: string): string =>
  `the '${server}' MCP server needs a sign-in; call operator_mcp_sign_in to start one`

const atOf = (nowMs: number, offsetMs: number): string => new Date(nowMs + offsetMs).toISOString()

const warnOf = (args: { check: Check; message: string }): void => {
  args.check.deps.log?.warn({ source: 'mcp-task', message: args.message })
}

const cancelOf = async (check: Check): Promise<boolean> => {
  try {
    await modernCancelOf({
      url: check.task.serverUrl,
      headers: check.headers,
      token: async () => check.token,
      discover: check.task.discover ?? undefined,
      taskId: check.task.serverTaskId,
    })
    return true
  } catch (error) {
    warnOf({
      check,
      message: `cancelling '${check.task.serverTaskId}' failed: ${messageOf(error)}`,
    })
    return false
  }
}

const writeOf = async (args: {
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

const releaseOf = async (args: {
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

const deferOf = async (args: {
  check: Check
  nowMs: number
  status?: EMcpTaskStatus | undefined
  statusMessage: string | undefined
  pollIntervalMs?: number | undefined
  failingSince?: string | null | undefined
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
      ...(args.failingSince === undefined ? {} : { failingSince: args.failingSince }),
      releaseLease: true,
    },
  })
}

const endOf = async (args: {
  check: Check
  outcome: EMcpTaskOutcome
  reason: EMcpTaskEndReason
  answer: McpTaskAnswer | undefined
  rendered?: { resultText: string; resultFailed: boolean } | undefined
}): Promise<void> => {
  const task = args.check.task
  const text = mcpTaskEndingTextOf({
    outcome: args.outcome,
    reason: args.reason,
    server: task.server,
    answer: args.answer,
    resultText: args.rendered?.resultText,
    resultFailed: args.rendered?.resultFailed,
  })
  await args.check.deps.plane.finishMcpTask({
    taskId: task.id,
    leaseOwner: args.check.owner,
    outcome: args.outcome,
    text,
    reason: args.reason,
    ...(args.answer === undefined ? {} : { answer: args.answer }),
    ...(args.rendered === undefined ? {} : { resultFailed: args.rendered.resultFailed }),
  })
}

const renderedOf = (
  answer: McpTaskAnswer,
): { resultText: string; resultFailed: boolean } | undefined => {
  if (answer.status !== EMcpTaskStatus.Completed) return undefined
  const result = callResultOf(answer.result)
  return { resultText: taskResultTextOf(result), resultFailed: result.isError === true }
}

const endForOf = async (args: {
  check: Check
  answer: McpTaskAnswer | undefined
  outcome: EMcpTaskOutcome
  reason: EMcpTaskEndReason
}): Promise<void> => {
  if (args.reason === EMcpTaskEndReason.InputRequired) await cancelOf(args.check)
  await endOf({
    check: args.check,
    outcome: args.outcome,
    reason: args.reason,
    answer: args.answer,
    ...(args.answer === undefined ? {} : { rendered: renderedOf(args.answer) }),
  })
}

const tokenMessageOf = (args: { task: McpTaskRow; token: McpToken }): string =>
  args.token.kind === EMcpToken.Unavailable || args.token.kind === EMcpToken.Refused
    ? args.token.reason
    : signInMessageOf(args.task.server)

const serverGoneOf = async (args: { check: Check; nowMs: number }): Promise<void> => {
  if (args.check.task.endedAt !== null) {
    await releaseOf({
      check: args.check,
      nextPollAt: atOf(args.nowMs, MCP_TASK_POLL_BACKOFF_MS),
      cancelPending: false,
    })
    return
  }
  await endOf({
    check: args.check,
    outcome: EMcpTaskOutcome.Unknown,
    reason: EMcpTaskEndReason.ServerGone,
    answer: undefined,
  })
}

const cancelledStoppedOf = async (args: { check: Check; nowMs: number }): Promise<void> => {
  if (!(await cancelOf(args.check))) {
    await releaseOf({ check: args.check, nextPollAt: atOf(args.nowMs, MCP_TASK_POLL_BACKOFF_MS) })
    return
  }
  await releaseOf({
    check: args.check,
    nextPollAt: atOf(args.nowMs, MCP_TASK_POLL_BACKOFF_MS),
    cancelPending: false,
  })
}

const cancelledRunningOf = async (args: { check: Check; nowMs: number }): Promise<boolean> => {
  if (!(await cancelOf(args.check))) {
    await releaseOf({ check: args.check, nextPollAt: atOf(args.nowMs, MCP_TASK_POLL_BACKOFF_MS) })
    return false
  }
  await writeOf({ check: args.check, announce: false, update: { cancelPending: false } })
  return true
}

export const checkMcpTask = async (args: {
  task: McpTaskRow
  owner: string
  deps: McpTaskCheckDeps
}): Promise<void> => {
  const task = args.task
  const nowMs = args.deps.now()
  const merged = loadMcpConfig({
    cloud: await args.deps.config.read({ sessionId: task.sessionId }),
  })
  const transport = merged.servers.find((entry) => entry.name === task.server)?.transport
  if (transport?.kind !== 'http' || !sameServerUrl(transport.url, task.serverUrl)) {
    await serverGoneOf({
      check: { ...args, token: { kind: EMcpToken.SignIn }, headers: undefined },
      nowMs,
    })
    return
  }
  const token = await args.deps.mcp
    .of(task.sessionId)
    .token({ name: task.server, url: task.serverUrl })
  const check: Check = { ...args, token, headers: transport.headers }
  if (task.endedAt !== null) {
    if (task.cancelPending) await cancelledStoppedOf({ check, nowMs })
    return
  }
  if (task.cancelPending && !(await cancelledRunningOf({ check, nowMs }))) return
  if (token.kind !== EMcpToken.Granted) {
    await deferOf({
      check,
      nowMs,
      statusMessage: tokenMessageOf({ task, token }),
      failingSince: task.failingSince ?? new Date(nowMs).toISOString(),
    })
    return
  }

  let answer: McpTaskAnswer | undefined
  try {
    answer = await modernTaskOf({
      url: task.serverUrl,
      headers: transport.headers,
      token: async () => token,
      discover: task.discover ?? undefined,
      taskId: task.serverTaskId,
    })
  } catch (error) {
    await deferOf({
      check,
      nowMs,
      statusMessage: messageOf(error),
      failingSince: task.failingSince ?? new Date(nowMs).toISOString(),
    })
    return
  }

  const failingSince =
    answer === undefined ? (task.failingSince ?? new Date(nowMs).toISOString()) : null
  const decision = decideMcpTaskCheck({
    task: answer,
    nowMs,
    startedAtMs: Date.parse(task.startedAt),
    unknownSinceMs: failingSince === null ? null : Date.parse(failingSince),
    server: 'present',
  })
  if (decision.kind === 'end') {
    await endForOf({ check, answer, outcome: decision.outcome, reason: decision.reason })
    return
  }
  await deferOf({
    check,
    nowMs,
    ...(answer === undefined ? {} : { status: answer.status }),
    statusMessage: decision.statusMessage,
    pollIntervalMs: decision.pollIntervalMs,
    failingSince,
  })
}
