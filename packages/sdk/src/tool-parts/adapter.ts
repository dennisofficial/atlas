import { ECallState, mergedCall, pairedKeyOf, type ToolCallInput } from '@dltech/atlas-tool-view'

import { eventPolicyMarkOf } from '../event-policy-types'

type Row = Record<string, unknown>

const isRecord = (value: unknown): value is Row =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const rowOf = (value: unknown): Row | undefined => {
  if (!isRecord(value)) return undefined
  const nested = value['event']
  return isRecord(nested) && typeof nested['type'] === 'string' ? nested : value
}

const nameOfRow = (row: Row): string | undefined => {
  if (typeof row['toolName'] === 'string' && row['toolName'] !== '') return row['toolName']
  if (typeof row['name'] === 'string' && row['name'] !== '') return row['name']
  const type = row['type']
  return typeof type === 'string' && type.startsWith('tool-')
    ? type.slice('tool-'.length)
    : undefined
}

const DENIAL = /denied|rejected|not approved|declined/i

const exitCodeOf = (output: unknown): number | undefined => {
  const record = isRecord(output) ? output : undefined
  const code = record?.['exitCode']
  return typeof code === 'number' && code !== 0 ? code : undefined
}

const noteOf = (row: Row): string | null => {
  const error = row['error']
  if (typeof error === 'string') return error
  if (isRecord(error) && typeof error['message'] === 'string') return error['message']
  const errorText = row['errorText']
  if (typeof errorText === 'string' && errorText.length > 0) return errorText
  if (typeof row['reason'] === 'string' && row['reason'].length > 0) return row['reason']
  const approval = row['approval']
  if (isRecord(approval)) {
    if (typeof approval['requestReason'] === 'string') return approval['requestReason']
    if (typeof approval['reason'] === 'string') return approval['reason']
  }
  return null
}

const normalizedOf = (value: unknown): ECallState | undefined =>
  Object.values(ECallState).find((state) => state === value)

const approvedOf = (row: Row): boolean | undefined => {
  const approval = row['approval']
  return isRecord(approval) && typeof approval['approved'] === 'boolean'
    ? approval['approved']
    : undefined
}

const stateOf = (row: Row): ECallState => {
  const state = row['state']
  const normalized = normalizedOf(state)
  if (normalized !== undefined) return normalized
  const note = noteOf(row)
  if (state === 'input-streaming' || state === 'input-available') return ECallState.Pending
  if (state === 'approval-requested') return ECallState.AwaitingApproval
  if (state === 'approval-responded')
    return approvedOf(row) === false ? ECallState.Denied : ECallState.Pending
  if (state === 'output-denied') return ECallState.Denied
  if (state === 'output-error') {
    return note !== null && DENIAL.test(note) ? ECallState.Denied : ECallState.Failed
  }
  if (state === 'output-available') {
    return exitCodeOf(row['output']) === undefined ? ECallState.Ok : ECallState.Failed
  }
  if (row['type'] === 'tool-denied') return ECallState.Denied
  if (row['type'] === 'tool-called') return ECallState.Pending
  if (row['error'] !== undefined || row['ok'] === false) return ECallState.Failed
  if (exitCodeOf(row['output']) !== undefined) return ECallState.Failed
  return ECallState.Ok
}

const approvalIdOf = (row: Row): string | undefined => {
  const approval = row['approval']
  if (isRecord(approval) && typeof approval['id'] === 'string') return approval['id']
  return typeof row['approvalId'] === 'string' ? row['approvalId'] : undefined
}

const carriedTextOf = (output: unknown): string =>
  isRecord(output) && typeof output['modelText'] === 'string' ? output['modelText'] : ''

const STORED = new Set(['tool-called', 'tool-result', 'tool-denied'])

const isStored = (value: unknown): boolean => {
  const row = rowOf(value)
  return typeof row?.['type'] === 'string' && STORED.has(row['type'])
}

export const toolCallOf = (value: unknown): ToolCallInput | undefined => {
  const row = rowOf(value)
  if (row === undefined) return undefined
  const name = nameOfRow(row)
  if (name === undefined) return undefined
  const mark = eventPolicyMarkOf(value) ?? eventPolicyMarkOf(row)
  const withheld = mark?.input === 'withheld'
  const callId = typeof row['callId'] === 'string' ? row['callId'] : undefined
  const toolCallId = typeof row['toolCallId'] === 'string' ? row['toolCallId'] : undefined
  const at = typeof row['at'] === 'string' ? row['at'] : null
  const settledAt = typeof row['settledAt'] === 'string' ? row['settledAt'] : null
  const approvalId = approvalIdOf(row)

  return {
    callId: (callId ?? toolCallId ?? 'call-unknown') as ToolCallInput['callId'],
    threadId: typeof row['threadId'] === 'string' ? row['threadId'] : undefined,
    name,
    input: withheld ? undefined : (row['input'] ?? undefined),
    output: withheld ? undefined : row['output'],
    modelText:
      typeof row['modelText'] === 'string' ? row['modelText'] : carriedTextOf(row['output']),
    cwd: typeof row['cwd'] === 'string' ? row['cwd'] : '',
    state: stateOf(row),
    note: noteOf(row),
    at,
    settledAt,
    ...(approvalId === undefined ? {} : { approvalId }),
    attachments: [],
  }
}

export const toolCallsOf = (values: readonly unknown[]): readonly ToolCallInput[] => {
  const calls: ToolCallInput[] = []
  const open = new Map<string, number>()

  for (const [index, value] of values.entries()) {
    const read = toolCallOf(value)
    if (read === undefined) continue
    const row = rowOf(value)
    const named = typeof row?.['callId'] === 'string' || typeof row?.['toolCallId'] === 'string'
    const call = named ? read : { ...read, callId: `part-${index}` as ToolCallInput['callId'] }
    const stored = isStored(value)
    const key = pairedKeyOf(call)
    const at = stored ? open.get(key) : undefined
    const earlier = at === undefined ? undefined : calls[at]

    if (at !== undefined && earlier !== undefined) {
      calls[at] = mergedCall(earlier, call)
      continue
    }

    if (stored) open.set(key, calls.length)
    calls.push(call)
  }

  return calls
}
