import type { McpTaskRow } from '@dltech/atlas-control'
import {
  EMcpTaskEndReason,
  EMcpTaskOutcome,
  messageOf,
  mcpTaskExpiryOf,
  mcpTaskServerTextOf,
  decideMcpTaskCheck,
  type McpTaskAnswer,
} from '@dltech/atlas-core'
import {
  MCP_TASK_CHECK_TIMEOUT_MS,
  McpUnauthorizedError,
  cappedOf,
  firstThen,
  loadMcpConfig,
  modernTaskOf,
} from '@dltech/atlas-plugin-mcp/pod'
import { EMcpToken } from '@dltech/atlas-plugin-sdk'

import { sameServerUrl } from '../mcp-oauth/seal'
import { cancelledStoppedOf, cancelOf, serverGoneOf } from './check-cancel'
import { noticeLinkOf, sendLinkAnswersOf } from './check-link'
import {
  deferOf,
  finishOf,
  renderedOf,
  warnOf,
  type Check,
  type McpTaskCheckDeps,
} from './check-write'

export type { McpTaskCheckDeps } from './check-write'

export const MCP_TASK_NEEDS_SIGN_IN = 'Needs a sign-in'

export const MCP_TASK_UNREACHABLE = "Can't reach the server"

const endAnsweredOf = async (args: {
  check: Check
  answer: McpTaskAnswer
  outcome: EMcpTaskOutcome
  reason: EMcpTaskEndReason
}): Promise<void> => {
  if (args.reason === EMcpTaskEndReason.InputRequired) await cancelOf(args.check)
  const rendered = renderedOf(args.answer)
  const text = mcpTaskServerTextOf({
    answer: args.answer,
    ...(rendered === undefined ? {} : { resultText: rendered.resultText }),
  })
  await finishOf({
    check: args.check,
    outcome: args.outcome,
    reason: args.reason,
    text: cappedOf(text),
  })
}

const expiredOf = async (args: { check: Check; nowMs: number }): Promise<boolean> => {
  const decision = mcpTaskExpiryOf({
    nowMs: args.nowMs,
    startedAtMs: Date.parse(args.check.task.startedAt),
  })
  if (decision === undefined || decision.kind !== 'end') return false
  await finishOf({
    check: args.check,
    outcome: decision.outcome,
    reason: decision.reason,
    text: '',
  })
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
      check: { ...args, token: async () => ({ kind: EMcpToken.SignIn }), headers: undefined },
      nowMs,
    })
    return
  }
  const again = async () =>
    await args.deps.mcp.of(task.sessionId).token({ name: task.server, url: task.serverUrl })
  const token = await again()
  const check: Check = {
    ...args,
    token: firstThen({ first: token, again }),
    headers: transport.headers,
  }
  if (task.endedAt !== null) {
    if (task.cancelPending) await cancelledStoppedOf({ check, nowMs })
    return
  }
  if (token.kind === EMcpToken.Unavailable || token.kind === EMcpToken.Refused) {
    if (await expiredOf({ check, nowMs })) return
    await deferOf({ check, nowMs, statusMessage: token.reason, unknownSince: null })
    return
  }

  await sendLinkAnswersOf(check)

  let answer: McpTaskAnswer | undefined
  try {
    answer = await modernTaskOf({
      server: task.server,
      url: task.serverUrl,
      headers: transport.headers,
      token: check.token,
      discover: task.discover ?? undefined,
      taskId: task.serverTaskId,
      timeoutMs: MCP_TASK_CHECK_TIMEOUT_MS,
    })
  } catch (error) {
    if (await expiredOf({ check, nowMs })) return
    warnOf({ check, message: `checking '${task.serverTaskId}' failed: ${messageOf(error)}` })
    await deferOf({
      check,
      nowMs,
      statusMessage:
        error instanceof McpUnauthorizedError ? MCP_TASK_NEEDS_SIGN_IN : MCP_TASK_UNREACHABLE,
      unknownSince: null,
    })
    return
  }

  const unknownSince =
    answer === undefined ? (task.unknownSince ?? new Date(nowMs).toISOString()) : null
  const decision = decideMcpTaskCheck({
    task: answer,
    nowMs,
    startedAtMs: Date.parse(task.startedAt),
    unknownSinceMs: unknownSince === null ? null : Date.parse(unknownSince),
    server: 'present',
  })
  if (decision.kind === 'end') {
    if (answer === undefined) {
      await finishOf({
        check,
        outcome: decision.outcome,
        reason: decision.reason,
        text: '',
      })
      return
    }
    await endAnsweredOf({ check, answer, outcome: decision.outcome, reason: decision.reason })
    return
  }
  const written = await deferOf({
    check,
    nowMs,
    ...(answer === undefined ? {} : { status: answer.status }),
    statusMessage: decision.statusMessage,
    pollIntervalMs: decision.pollIntervalMs,
    unknownSince,
    links: decision.links,
  })
  const fresh = decision.links?.find((link) => !task.links.some((held) => held.key === link.key))
  if (written && fresh !== undefined) await noticeLinkOf({ check, key: fresh.key })
}
