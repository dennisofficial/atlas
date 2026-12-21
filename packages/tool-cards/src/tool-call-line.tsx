'use client'

import type { ReactNode } from 'react'

import type { ToolView } from '@dltech/atlas-tool-view'
import { ToolCall, type ToolDecision, type ToolFormatter } from '@dltech/atlas-tool-view/react'

import { CallLine } from './call-line'
import type { TraceStatus } from '@dltech/atlas-ui/ai/internal/step-line'

export type ToolCallLineProps = {
  view: ToolView
  formatter?: ToolFormatter | undefined
  icon?: ReactNode
  title?: ReactNode
  description?: ReactNode
  status?: TraceStatus
  defaultOpen?: boolean | undefined
  onDecision?: ((decision: ToolDecision) => void) | undefined
}

export function ToolCallLine({
  view,
  formatter,
  icon,
  title,
  description,
  status,
  defaultOpen,
  onDecision,
}: ToolCallLineProps) {
  return (
    <ToolCall.Root
      view={view}
      formatter={formatter}
      defaultOpen={defaultOpen}
      onDecision={onDecision}
    >
      <CallLine icon={icon} title={title} description={description} status={status} />
    </ToolCall.Root>
  )
}
