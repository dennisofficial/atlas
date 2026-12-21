'use client'

import type { ReactNode } from 'react'

import type { ToolView } from '@dltech/atlas-tool-view'
import {
  DEFAULT_FORMATTER,
  ToolGroup,
  type ToolDecision,
  type ToolFormatter,
} from '@dltech/atlas-tool-view/react'
import { WorkSummary } from '@dltech/atlas-ui/ai/work-summary'

export type ToolGroupCardProps = {
  views: readonly ToolView[]
  formatter?: ToolFormatter | undefined
  onDecision?: ((decision: ToolDecision) => void) | undefined
  title?: ReactNode
  duration?: string | undefined
  running?: boolean | undefined
  summary?: string | undefined
  live?: string | undefined
  failures?: number | undefined
  hint?: string | undefined
  defaultOpen?: boolean | undefined
  children?: ReactNode
}

const summaryOf = (args: { formatter: ToolFormatter; views: readonly ToolView[] }): string =>
  args.formatter.measure(args.views).replace(/^,\s*/, '')

export function ToolGroupCard({
  views,
  formatter,
  onDecision,
  title,
  duration = '',
  running,
  summary,
  live,
  failures,
  hint,
  defaultOpen,
  children,
}: ToolGroupCardProps) {
  const resolved = formatter ?? DEFAULT_FORMATTER
  return (
    <ToolGroup.Root views={views} formatter={formatter} onDecision={onDecision}>
      <WorkSummary
        title={title ?? resolved.sentence(views)}
        duration={duration}
        summary={summary ?? summaryOf({ formatter: resolved, views })}
        {...(running === undefined ? {} : { running })}
        {...(live === undefined ? {} : { live })}
        {...(failures === undefined ? {} : { failures })}
        {...(hint === undefined ? {} : { hint })}
        {...(defaultOpen === undefined ? {} : { defaultOpen })}
      >
        {children}
      </WorkSummary>
    </ToolGroup.Root>
  )
}
