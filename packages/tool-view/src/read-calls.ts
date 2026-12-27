import { mergedCall, pairedKeyOf } from './pair-calls'
import { ECallState, settled, type ToolCallInput } from './tool-runs'
import { ECallKind } from './tools/call-kind'
import { toolViewOf } from './view/tool-view'
import type { ToolView } from './view/types'

type Row = Record<string, unknown>

const isRecord = (value: unknown): value is Row =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const parsed = (value: unknown): unknown => {
  if (typeof value !== 'string') return value
  try {
    return JSON.parse(value) as unknown
  } catch {
    return value
  }
}

const rowOf = (value: unknown): Row | undefined => {
  if (!isRecord(value)) return undefined
  const nested = value['event']
  return isRecord(nested) && typeof nested['type'] === 'string' ? nested : value
}

const isView = (value: unknown): value is ToolView =>
  isRecord(value) &&
  isRecord(value['target']) &&
  isRecord(value['measure']) &&
  typeof value['kind'] === 'string' &&
  typeof value['tone'] === 'string'

const isCall = (value: unknown): value is ToolCallInput =>
  isRecord(value) &&
  typeof value['callId'] === 'string' &&
  typeof value['name'] === 'string' &&
  typeof value['state'] === 'string'

const nameOfRow = (row: Row): string | undefined => {
  if (typeof row['toolName'] === 'string' && row['toolName'] !== '') return row['toolName']
  if (typeof row['name'] === 'string' && row['name'] !== '') return row['name']
  const type = row['type']
  if (typeof type !== 'string') return undefined
  if (type === 'dynamic-tool') return undefined
  return type.startsWith('tool-') ? type.slice('tool-'.length) : undefined
}

const DENIAL = /denied|rejected|not approved|declined/i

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

const exitCodeOf = (output: unknown): number | undefined => {
  const record = isRecord(output) ? output : undefined
  const code = parsed(record?.['exitCode'])
  return typeof code === 'number' && code !== 0 ? code : undefined
}

const approvedOf = (row: Row): boolean | undefined => {
  const approval = row['approval']
  return isRecord(approval) && typeof approval['approved'] === 'boolean'
    ? approval['approved']
    : undefined
}

const stateOf = (row: Row): ECallState => {
  const state = row['state']
  const note = noteOf(row)
  if (state === 'input-streaming' || state === 'input-available') return ECallState.Pending
  if (state === 'approval-requested') return ECallState.AwaitingApproval
  if (state === 'approval-responded') {
    return approvedOf(row) === false ? ECallState.Denied : ECallState.Pending
  }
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

export function toolCallOfPart(value: unknown): ToolCallInput | undefined {
  const row = rowOf(value)
  if (row === undefined) return undefined
  const name = nameOfRow(row)
  if (name === undefined) return undefined
  const callId =
    typeof row['toolCallId'] === 'string'
      ? row['toolCallId']
      : typeof row['callId'] === 'string'
        ? row['callId']
        : undefined
  const approvalId = approvalIdOf(row)
  const at = typeof row['at'] === 'string' ? row['at'] : null
  const settledAt = typeof row['settledAt'] === 'string' ? row['settledAt'] : null

  return {
    callId: (callId ?? 'call-unknown') as ToolCallInput['callId'],
    threadId: typeof row['threadId'] === 'string' ? row['threadId'] : undefined,
    name,
    input: parsed(row['input']),
    output: parsed(row['output']),
    modelText: typeof row['modelText'] === 'string' ? row['modelText'] : '',
    cwd: typeof row['cwd'] === 'string' ? row['cwd'] : '',
    state: stateOf(row),
    note: noteOf(row),
    at,
    settledAt,
    ...(approvalId === undefined ? {} : { approvalId }),
    attachments: [],
  }
}

const partsOfMessage = (message: unknown): readonly unknown[] =>
  isRecord(message) && Array.isArray(message['parts']) ? message['parts'] : []

const itemsOf = (item: unknown): readonly unknown[] => {
  if (isView(item)) return [item]
  const parts = partsOfMessage(item)
  return parts.length > 0 ? parts : [item]
}

type ReadEntry = { kind: 'view'; view: ToolView } | { kind: 'call'; call: ToolCallInput }

function entriesOfRead(items: readonly unknown[]): ReadEntry[] {
  const entries: ReadEntry[] = []
  const open = new Map<string, number>()

  for (const item of items.flatMap(itemsOf)) {
    if (isView(item)) {
      entries.push({ kind: 'view', view: item })
      continue
    }
    const read = isCall(item) ? item : toolCallOfPart(item)
    if (read === undefined) continue
    const ordinal = entries.filter((entry) => entry.kind === 'call').length
    const call: ToolCallInput =
      read.callId === 'call-unknown'
        ? { ...read, callId: `part-${ordinal}` as ToolCallInput['callId'] }
        : read
    const key = pairedKeyOf(call)
    const at = open.get(key)
    const earlier = at === undefined ? undefined : entries[at]

    if (at !== undefined && earlier?.kind === 'call' && !settled(earlier.call)) {
      entries[at] = { kind: 'call', call: mergedCall(earlier.call, call) }
      continue
    }

    open.set(key, entries.length)
    entries.push({ kind: 'call', call })
  }

  return entries
}

export function toolCallsFrom(items: readonly unknown[]): readonly ToolCallInput[] {
  return entriesOfRead(items).flatMap((entry) => (entry.kind === 'call' ? [entry.call] : []))
}

export function toolViewsFrom(items: readonly unknown[]): readonly ToolView[] {
  return entriesOfRead(items).flatMap((entry) =>
    entry.kind === 'view'
      ? [entry.view]
      : [toolViewOf({ call: entry.call, cwd: entry.call.cwd ?? '' })],
  )
}

const KIND_VALUES = new Set<string>(Object.values(ECallKind))

export const isToolView = (value: unknown): value is ToolView =>
  isView(value) && KIND_VALUES.has(value.kind)
