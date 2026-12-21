import { cloudTextOf, ECallState, type ToolView } from '@dltech/atlas-tool-view'
import { cloudFormatter, type ToolFormatter } from '@dltech/atlas-tool-view/react'
import { EToolKind, TOOL_KINDS } from '@dltech/atlas-ui/ai/internal/kinds'

import { toolKindOf } from '../call-kind'

const TITLED_STATES: readonly ECallState[] = [ECallState.Ok, ECallState.Failed, ECallState.Denied]

const targetValueOf = (view: ToolView): string => {
  if (view.label !== undefined && view.label.length > 0) return view.label
  const target = view.target
  if ('value' in target && target.value !== undefined) return target.value
  return view.name
}

const lineOf = (kind: EToolKind, state: ECallState, label: string): string => {
  const appearance = TOOL_KINDS[kind]
  if (state === ECallState.Pending) return `${appearance.running} ${label}`
  if (state === ECallState.AwaitingApproval) return `${appearance.ask} ${label}?`
  if (state === ECallState.Failed) return `${appearance.error} ${label}`
  if (state === ECallState.Denied) return `Denied ${label}`
  return `${appearance.done} ${label}`
}

export function cloudCardTitle(view: ToolView): string {
  const label = targetValueOf(view)
  const kind = toolKindOf(view)
  if (kind !== undefined) return lineOf(kind, view.state, label)
  if (TITLED_STATES.includes(view.state)) return cloudTextOf(view).line
  return lineOf(EToolKind.Shell, view.state, label)
}

export const cloudCardFormatter: ToolFormatter = { ...cloudFormatter, title: cloudCardTitle }
