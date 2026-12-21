import { createContext, useContext } from 'react'

import type { ToolApproval, ToolView } from '../view/types'
import { DEFAULT_FORMATTER, type ToolFormatter } from './formatter'

export type ToolDecision = {
  approved: boolean
  approval: ToolApproval
  view: ToolView
}

export type ToolGroupValue = {
  views: readonly ToolView[]
  formatter: ToolFormatter
  onDecision: ((decision: ToolDecision) => void) | undefined
}

export type ToolCallValue = {
  view: ToolView
  formatter: ToolFormatter
  open: boolean
  contentId: string
  setOpen: (open: boolean) => void
  onDecision: ((decision: ToolDecision) => void) | undefined
}

export const ToolGroupContext = createContext<ToolGroupValue | null>(null)

export const ToolCallContext = createContext<ToolCallValue | null>(null)

export function useToolGroup(): ToolGroupValue {
  const value = useContext(ToolGroupContext)
  if (value === null) throw new Error('ToolGroup parts need a ToolGroup.Root')
  return value
}

export function useToolGroupOrNone(): ToolGroupValue | null {
  return useContext(ToolGroupContext)
}

export function useToolCall(): ToolCallValue {
  const value = useContext(ToolCallContext)
  if (value === null) throw new Error('ToolCall parts need a ToolCall.Root')
  return value
}

export const formatterOr = (formatter: ToolFormatter | undefined): ToolFormatter =>
  formatter ?? DEFAULT_FORMATTER
