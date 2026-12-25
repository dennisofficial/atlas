'use client'

import type { ReactNode } from 'react'

import { ECallState, type ToolView } from '@dltech/atlas-tool-view'
import { ToolCall, useToolCall } from '@dltech/atlas-tool-view/react'
import { EToolKind, TOOL_KINDS } from '@dltech/atlas-ui/ai/internal/kinds'
import { StepLine, type TraceStatus } from '@dltech/atlas-ui/ai/internal/step-line'

import { toolKindOf } from './call-kind'

export type CallLineProps = {
  icon?: ReactNode
  title?: ReactNode
  description?: ReactNode
  status?: TraceStatus
}

export const statusOfView = (view: ToolView): TraceStatus => {
  if (view.waiting === true) return 'pending'
  if (view.state === ECallState.Pending) return 'running'
  if (view.state === ECallState.Failed) return 'error'
  return undefined
}

export const iconOfView = (view: ToolView): ReactNode => {
  const kind = toolKindOf(view) ?? EToolKind.Shell
  const Icon = TOOL_KINDS[kind].icon
  return <Icon />
}

export function CallLine({ icon, title, description, status }: CallLineProps) {
  const call = useToolCall()
  const elapsed =
    call.view.elapsedMs === null ? undefined : call.formatter.elapsed(call.view.elapsedMs)
  return (
    <StepLine
      icon={icon ?? iconOfView(call.view)}
      title={title === undefined ? <ToolCall.Title /> : <ToolCall.Title>{title}</ToolCall.Title>}
      description={description ?? elapsed}
      status={status ?? statusOfView(call.view)}
    />
  )
}
