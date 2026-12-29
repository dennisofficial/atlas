import { z } from 'zod'

import { mcpTaskLinksOf, type McpTaskLink } from './task-link'
import { EMcpTaskStatus } from './task-status'

export { EMcpTaskStatus } from './task-status'

export enum EMcpTaskOutcome {
  Completed = 'completed',
  Failed = 'failed',
  Cancelled = 'cancelled',
  Stopped = 'stopped',
  Unknown = 'unknown',
}

export enum EMcpTaskEndReason {
  Answered = 'answered',
  InputRequired = 'input-required',
  Unknown = 'unknown',
  Expired = 'expired',
  ServerGone = 'server-gone',
}

export const MCP_TASK_POLL_MIN_MS = 1_000

export const MCP_TASK_POLL_MAX_MS = 30_000

export const MCP_TASK_POLL_DEFAULT_MS = 2_000

export const MCP_TASK_POLL_BACKOFF_MS = 30_000

export const MCP_TASK_UNKNOWN_GRACE_MS = 5 * 60_000

export const MCP_TASK_MAX_OPEN_MS = 7 * 24 * 60 * 60_000

export const MCP_TASK_CANCEL_GIVE_UP_MS = 10 * 60_000

const taskErrorSchema = z.object({
  code: z.number().optional(),
  message: z.string(),
})

export const mcpTaskAnswerSchema = z.object({
  taskId: z.string().min(1),
  status: z.enum(EMcpTaskStatus),
  statusMessage: z.string().optional(),
  pollIntervalMs: z.number().optional(),
  result: z.unknown().optional(),
  error: taskErrorSchema.optional(),
  inputRequests: z.unknown().optional(),
})

export type McpTaskAnswer = z.infer<typeof mcpTaskAnswerSchema>

export type McpTaskServerState = 'present' | 'gone'

export type McpTaskCheck =
  | {
      kind: 'wait'
      pollIntervalMs: number
      statusMessage: string | undefined
      links?: McpTaskLink[] | undefined
    }
  | { kind: 'end'; outcome: EMcpTaskOutcome; reason: EMcpTaskEndReason }

export const mcpTaskPollIntervalOf = (ms: number | undefined): number =>
  ms === undefined || !Number.isFinite(ms)
    ? MCP_TASK_POLL_DEFAULT_MS
    : Math.min(MCP_TASK_POLL_MAX_MS, Math.max(MCP_TASK_POLL_MIN_MS, Math.round(ms)))

const ended = (args: { outcome: EMcpTaskOutcome; reason: EMcpTaskEndReason }): McpTaskCheck => ({
  kind: 'end',
  ...args,
})

export const mcpTaskExpiryOf = (args: {
  nowMs: number
  startedAtMs: number
}): McpTaskCheck | undefined =>
  args.nowMs - args.startedAtMs >= MCP_TASK_MAX_OPEN_MS
    ? ended({ outcome: EMcpTaskOutcome.Unknown, reason: EMcpTaskEndReason.Expired })
    : undefined

const inputRequiredOf = (task: McpTaskAnswer): McpTaskCheck => {
  const links = mcpTaskLinksOf(task.inputRequests)
  if (links === undefined)
    return ended({ outcome: EMcpTaskOutcome.Failed, reason: EMcpTaskEndReason.InputRequired })
  return {
    kind: 'wait',
    pollIntervalMs: mcpTaskPollIntervalOf(task.pollIntervalMs),
    statusMessage: task.statusMessage,
    links,
  }
}

const isErrorResultOf = (value: unknown): boolean =>
  typeof value === 'object' && value !== null && Reflect.get(value, 'isError') === true

export const decideMcpTaskCheck = (args: {
  task: McpTaskAnswer | undefined
  nowMs: number
  startedAtMs: number
  unknownSinceMs: number | null
  server: McpTaskServerState
}): McpTaskCheck => {
  if (args.server === 'gone')
    return ended({ outcome: EMcpTaskOutcome.Unknown, reason: EMcpTaskEndReason.ServerGone })
  const expired = mcpTaskExpiryOf(args)
  if (expired !== undefined) return expired
  const task = args.task
  if (task === undefined) {
    const since = args.unknownSinceMs
    if (since !== null && args.nowMs - since >= MCP_TASK_UNKNOWN_GRACE_MS)
      return ended({ outcome: EMcpTaskOutcome.Unknown, reason: EMcpTaskEndReason.Unknown })
    return {
      kind: 'wait',
      pollIntervalMs: MCP_TASK_POLL_BACKOFF_MS,
      statusMessage: 'The server does not know this task yet',
    }
  }
  switch (task.status) {
    case EMcpTaskStatus.Working:
      return {
        kind: 'wait',
        pollIntervalMs: mcpTaskPollIntervalOf(task.pollIntervalMs),
        statusMessage: task.statusMessage,
      }
    case EMcpTaskStatus.Completed:
      return isErrorResultOf(task.result)
        ? ended({ outcome: EMcpTaskOutcome.Failed, reason: EMcpTaskEndReason.Answered })
        : ended({ outcome: EMcpTaskOutcome.Completed, reason: EMcpTaskEndReason.Answered })
    case EMcpTaskStatus.Failed:
      return ended({ outcome: EMcpTaskOutcome.Failed, reason: EMcpTaskEndReason.Answered })
    case EMcpTaskStatus.Cancelled:
      return ended({ outcome: EMcpTaskOutcome.Cancelled, reason: EMcpTaskEndReason.Answered })
    case EMcpTaskStatus.InputRequired:
      return inputRequiredOf(task)
  }
}
