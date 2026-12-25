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

const lineOf = (args: {
  kind: EToolKind
  state: ECallState
  label: string
  waiting: boolean
}): string => {
  const appearance = TOOL_KINDS[args.kind]
  if (args.waiting) return `Waiting to ${appearance.ask.toLowerCase()} ${args.label}`
  if (args.state === ECallState.Pending) return `${appearance.running} ${args.label}`
  if (args.state === ECallState.AwaitingApproval) return `${appearance.ask} ${args.label}?`
  if (args.state === ECallState.Failed) return `${appearance.error} ${args.label}`
  if (args.state === ECallState.Denied) return `Denied ${args.label}`
  return `${appearance.done} ${args.label}`
}

export function cloudCardTitle(view: ToolView): string {
  const label = targetValueOf(view)
  const kind = toolKindOf(view)
  const waiting = view.waiting === true
  if (kind !== undefined) return lineOf({ kind, state: view.state, label, waiting })
  if (TITLED_STATES.includes(view.state)) return cloudTextOf(view).line
  return lineOf({ kind: EToolKind.Shell, state: view.state, label, waiting })
}

export const cloudCardFormatter: ToolFormatter = { ...cloudFormatter, title: cloudCardTitle }
