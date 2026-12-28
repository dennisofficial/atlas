import {
  EMcpTaskEndReason,
  EMcpTaskOutcome,
  MCP_TASK_POLL_BACKOFF_MS,
  messageOf,
} from '@dltech/atlas-core'
import { MCP_TASK_CHECK_TIMEOUT_MS, modernCancelOf } from '@dltech/atlas-plugin-mcp/pod'

import { atOf, finishOf, releaseOf, warnOf, type Check } from './check-write'

export const cancelOf = async (check: Check): Promise<boolean> => {
  try {
    await modernCancelOf({
      server: check.task.server,
      url: check.task.serverUrl,
      headers: check.headers,
      token: async () => check.token,
      discover: check.task.discover ?? undefined,
      taskId: check.task.serverTaskId,
      timeoutMs: MCP_TASK_CHECK_TIMEOUT_MS,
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

export const serverGoneOf = async (args: { check: Check; nowMs: number }): Promise<void> => {
  if (args.check.task.endedAt !== null) {
    await releaseOf({
      check: args.check,
      nextPollAt: atOf(args.nowMs, MCP_TASK_POLL_BACKOFF_MS),
      cancelPending: false,
    })
    return
  }
  await finishOf({
    check: args.check,
    outcome: EMcpTaskOutcome.Unknown,
    reason: EMcpTaskEndReason.ServerGone,
    text: '',
  })
}

export const cancelledStoppedOf = async (args: { check: Check; nowMs: number }): Promise<void> => {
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
