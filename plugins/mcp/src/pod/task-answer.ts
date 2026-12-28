import { ProtocolError } from '@modelcontextprotocol/client'
import type { DetailedTask } from '@modelcontextprotocol/client/ext/tasks'
import {
  EMcpTaskStatus,
  messageOf,
  mcpTaskAnswerSchema,
  type McpTaskAnswer,
} from '@dltech/atlas-core'

const statusOf = (status: DetailedTask['status']): EMcpTaskStatus => {
  switch (status) {
    case 'working':
      return EMcpTaskStatus.Working
    case 'input_required':
      return EMcpTaskStatus.InputRequired
    case 'completed':
      return EMcpTaskStatus.Completed
    case 'cancelled':
      return EMcpTaskStatus.Cancelled
    case 'failed':
      return EMcpTaskStatus.Failed
  }
}

const errorOf = (raw: unknown): { code?: number; message: string } => {
  if (typeof raw !== 'object' || raw === null) return { message: messageOf(raw) }
  const record = raw as { code?: unknown; message?: unknown }
  return {
    ...(typeof record.code === 'number' ? { code: record.code } : {}),
    message: typeof record.message === 'string' ? record.message : messageOf(raw),
  }
}

export const taskAnswerOf = (task: DetailedTask): McpTaskAnswer => {
  const record = task as unknown as Record<string, unknown>
  return mcpTaskAnswerSchema.parse({
    taskId: task.taskId,
    status: statusOf(task.status),
    ...(typeof record['statusMessage'] === 'string'
      ? { statusMessage: record['statusMessage'] }
      : {}),
    ...(typeof record['pollIntervalMs'] === 'number'
      ? { pollIntervalMs: record['pollIntervalMs'] }
      : {}),
    ...(record['result'] === undefined ? {} : { result: record['result'] }),
    ...(record['error'] === undefined ? {} : { error: errorOf(record['error']) }),
    ...(record['inputRequests'] === undefined ? {} : { inputRequests: record['inputRequests'] }),
  })
}

export const isUnknownTask = (error: unknown): boolean =>
  (error instanceof ProtocolError && error.code === -32602) ||
  (typeof error === 'object' && error !== null && (error as { code?: unknown }).code === -32602)
