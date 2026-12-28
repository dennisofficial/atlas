import { eventPolicyMarkOf, type EventPolicyMark } from '../event-policy-types'

export type ToolItem = {
  name: string
  callId?: string | undefined
  threadId?: string | undefined
  input?: unknown
  output?: unknown
  failed: boolean
  mark?: EventPolicyMark | undefined
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const rowOf = (value: unknown): Record<string, unknown> | undefined => {
  if (!isRecord(value)) return undefined
  const nested = value['event']
  return isRecord(nested) && typeof nested['type'] === 'string' ? nested : value
}

const nameOfRow = (row: Record<string, unknown>): string | undefined => {
  if (typeof row['toolName'] === 'string' && row['toolName'] !== '') return row['toolName']
  if (typeof row['name'] === 'string' && row['name'] !== '') return row['name']
  const type = row['type']
  return typeof type === 'string' && type.startsWith('tool-')
    ? type.slice('tool-'.length)
    : undefined
}

const failedOf = (row: Record<string, unknown>): boolean =>
  row['state'] === 'output-error' || row['error'] !== undefined || row['ok'] === false

export const toolItemOf = (value: unknown): ToolItem | undefined => {
  const row = rowOf(value)
  if (row === undefined) return undefined
  const name = nameOfRow(row)
  if (name === undefined) return undefined
  const mark = eventPolicyMarkOf(value) ?? eventPolicyMarkOf(row)
  const input = mark?.input === 'withheld' ? undefined : (row['input'] ?? undefined)
  return {
    name,
    ...(typeof row['callId'] === 'string' ? { callId: row['callId'] } : {}),
    ...(typeof row['threadId'] === 'string' ? { threadId: row['threadId'] } : {}),
    ...(input === undefined ? {} : { input }),
    ...(row['output'] === undefined ? {} : { output: row['output'] }),
    failed: failedOf(row),
    ...(mark === undefined ? {} : { mark }),
  }
}
