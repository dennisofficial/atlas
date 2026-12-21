import {
  ECallState,
  settled,
  toolViewOf,
  type ToolCallInput,
  type ToolView,
} from '@dltech/atlas-tool-view'
import { isToolView } from '@dltech/atlas-tool-view/react'

import { toolCallOf } from '../tool-parts/adapter'

type Row = Record<string, unknown>

const isRecord = (value: unknown): value is Row =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const rowOf = (value: unknown): Row | undefined => {
  if (!isRecord(value)) return undefined
  const nested = value['event']
  return isRecord(nested) && typeof nested['type'] === 'string' ? nested : value
}

const partsOf = (value: unknown): readonly unknown[] | undefined => {
  if (typeof value !== 'object' || value === null) return undefined
  const parts = (value as { parts?: unknown }).parts
  return Array.isArray(parts) ? parts : undefined
}

const STATES = new Set<string>(Object.values(ECallState))

const isCall = (value: unknown): value is ToolCallInput =>
  isRecord(value) &&
  typeof value['callId'] === 'string' &&
  typeof value['name'] === 'string' &&
  typeof value['state'] === 'string' &&
  typeof value['modelText'] === 'string' &&
  STATES.has(value['state'])

const STORED = new Set(['tool-called', 'tool-result', 'tool-denied'])

const isStored = (value: unknown): boolean => {
  const row = rowOf(value)
  return typeof row?.['type'] === 'string' && STORED.has(row['type'])
}

type Entry =
  | { kind: 'view'; view: ToolView }
  | { kind: 'call'; call: ToolCallInput; stored: boolean; key: string }

const keyOf = (call: ToolCallInput): string => `${call.threadId ?? ''}:${call.callId}`

const mergedCall = (first: ToolCallInput, later: ToolCallInput): ToolCallInput => ({
  ...first,
  output: later.output,
  modelText: later.modelText.length > 0 ? later.modelText : first.modelText,
  state: settled(later) ? later.state : first.state,
  note: later.note ?? first.note,
  settledAt: later.settledAt ?? first.settledAt,
})

function entriesOf(items: readonly unknown[]): Entry[] {
  const entries: Entry[] = []
  const open = new Map<string, number>()

  for (const item of items.flatMap((value) => partsOf(value) ?? [value])) {
    if (isToolView(item)) {
      entries.push({ kind: 'view', view: item })
      continue
    }

    const call = isCall(item) ? item : toolCallOf(item)
    if (call === undefined) continue
    const stored = isStored(item)
    const key = keyOf(call)
    const at = stored ? open.get(key) : undefined

    if (at !== undefined) {
      const earlier = entries[at]
      if (earlier?.kind === 'call' && earlier.stored) {
        entries[at] = { ...earlier, call: mergedCall(earlier.call, call) }
        continue
      }
    }

    if (stored) open.set(key, entries.length)
    entries.push({ kind: 'call', call, stored, key })
  }

  return entries
}

export const toolCallsIn = (items: readonly unknown[]): readonly ToolCallInput[] =>
  entriesOf(items).flatMap((entry) => (entry.kind === 'call' ? [entry.call] : []))

const viewOfCall = (call: ToolCallInput, cwd: string): ToolView => {
  const own = call.cwd ?? ''
  const resolved = own === '' ? cwd : own
  return toolViewOf({ call: { ...call, cwd: resolved }, cwd: resolved })
}

export const toolViewsIn = (items: readonly unknown[], cwd = ''): readonly ToolView[] =>
  entriesOf(items).map((entry) =>
    entry.kind === 'view' ? entry.view : viewOfCall(entry.call, cwd),
  )
