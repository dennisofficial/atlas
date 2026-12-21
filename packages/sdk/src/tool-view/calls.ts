import { isToolView } from '@dltech/atlas-tool-view/react'
import { type ToolCallInput, type ToolView, toolViewOf } from '@dltech/atlas-tool-view'

import { toolCallsOf } from '../tool-parts/adapter'

const partsOf = (value: unknown): readonly unknown[] | undefined => {
  if (typeof value !== 'object' || value === null) return undefined
  const parts = (value as { parts?: unknown }).parts
  return Array.isArray(parts) ? parts : undefined
}

export const toolCallsIn = (items: readonly unknown[]): readonly ToolCallInput[] =>
  toolCallsOf(items.flatMap((item) => partsOf(item) ?? [item]))

export const toolViewsIn = (items: readonly unknown[], cwd = ''): readonly ToolView[] => {
  if (items.every(isToolView)) return items
  return toolCallsIn(items).map((call) => {
    const own = call.cwd ?? ''
    const resolved = own === '' ? cwd : own
    return toolViewOf({ call: { ...call, cwd: resolved }, cwd: resolved })
  })
}
