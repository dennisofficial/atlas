'use client'

import type { ReactNode } from 'react'
import { ChevronRightIcon } from 'lucide-react'

import { ECallState, type ToolView } from '@dltech/atlas-tool-view'
import {
  ToolCall,
  type ToolDecision,
  type ToolFormatter,
  useToolCall,
} from '@dltech/atlas-tool-view/react'
import { Confirmation, EConfirmationState } from '@dltech/atlas-ui/ai/confirmation'
import type { TraceStatus } from '@dltech/atlas-ui/ai/internal/step-line'
import { Trace, TraceIcon } from '@dltech/atlas-ui/components/trace'

import { CallLine, iconOfView } from './call-line'
import { ToolDiff } from './tool-diff'
import { ToolOutput } from './tool-output'

const TRIGGER =
  'group/trace flex w-fit max-w-full min-w-0 cursor-pointer items-center gap-1 rounded-md text-left text-muted-foreground transition-colors outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 has-[[data-status=error]]:text-destructive'

const CONTENT =
  'mt-2 mb-1 ml-[calc(--spacing(2)-1px)] min-h-0 min-w-0 overflow-hidden border-l pr-1 pl-4 leading-relaxed wrap-break-word text-muted-foreground'

const CONTENT_PANEL =
  'grid grid-rows-[1fr] overflow-hidden transition-[grid-template-rows] duration-200 starting:grid-rows-[0fr] motion-reduce:transition-none'

export type ToolCallCardProps = {
  view: ToolView
  formatter?: ToolFormatter | undefined
  onDecision?: ((decision: ToolDecision) => void) | undefined
  defaultOpen?: boolean | undefined
  open?: boolean | undefined
  onOpenChange?: ((open: boolean) => void) | undefined
  icon?: ReactNode
  title?: ReactNode
  description?: ReactNode
  body?: ReactNode
  outputText?: string | undefined
  showOutput?: boolean | undefined
}

function decide(args: {
  approved: boolean
  onDecision: ((decision: ToolDecision) => void) | undefined
  view: ToolView
}) {
  const approval = args.view.approval
  if (approval === undefined || args.onDecision === undefined) return
  args.onDecision({ approved: args.approved, approval, view: args.view })
}

function DecisionCard({ icon, title }: { icon?: ReactNode; title?: ReactNode }) {
  const call = useToolCall()
  const handleApprove = () =>
    decide({ approved: true, onDecision: call.onDecision, view: call.view })
  const handleDeny = () => decide({ approved: false, onDecision: call.onDecision, view: call.view })
  return (
    <Confirmation
      icon={icon ?? iconOfView(call.view)}
      title={title === undefined ? <ToolCall.Title /> : <ToolCall.Title>{title}</ToolCall.Title>}
      state={EConfirmationState.Pending}
      onApprove={handleApprove}
      onDeny={handleDeny}
    />
  )
}

function DiffNote() {
  return (
    <span className="inline-flex gap-2">
      <ToolCall.Stats />
      <ToolCall.Elapsed />
    </span>
  )
}

export function ToolCallCard({
  view,
  formatter,
  onDecision,
  defaultOpen,
  open,
  onOpenChange,
  icon,
  title,
  description,
  body,
  outputText,
  showOutput,
}: ToolCallCardProps) {
  if (view.state === ECallState.AwaitingApproval) {
    return (
      <ToolCall.Root view={view} formatter={formatter} onDecision={onDecision}>
        <DecisionCard icon={icon} title={title} />
      </ToolCall.Root>
    )
  }

  const hasDiff = view.detail.diff !== undefined
  const note = description ?? (hasDiff ? <DiffNote /> : undefined)
  const output =
    showOutput === false
      ? undefined
      : (body ??
        (hasDiff ? (
          <ToolDiff view={view} />
        ) : outputText !== undefined ? (
          <ToolOutput view={view} text={outputText} />
        ) : view.detail.lines.length > 0 ? (
          <ToolOutput view={view} />
        ) : undefined))

  return (
    <Trace>
      <div
        data-slot="tool-line"
        className="min-w-0 rounded-lg px-2 py-1.5 transition-colors hover:bg-foreground/[0.04]"
      >
        <ToolCall.Root
          view={view}
          formatter={formatter}
          defaultOpen={defaultOpen ?? view.state === ECallState.Failed}
          open={open}
          onOpenChange={onOpenChange}
          onDecision={onDecision}
        >
          {output === undefined ? (
            <CallLine icon={icon} title={title} description={note} />
          ) : (
            <>
              <ToolCall.Trigger className={TRIGGER}>
                <CallLine icon={icon} title={title} description={note} />
                <TraceIcon className="transition-transform group-aria-expanded/trace:rotate-90">
                  <ChevronRightIcon />
                </TraceIcon>
              </ToolCall.Trigger>
              <ToolCall.Content className={CONTENT_PANEL}>
                <div data-slot="trace-collapsible-content-inner" className={CONTENT}>
                  {output}
                </div>
              </ToolCall.Content>
            </>
          )}
        </ToolCall.Root>
      </div>
    </Trace>
  )
}

export type ToolEditCardProps = {
  view: ToolView
  formatter?: ToolFormatter | undefined
  defaultOpen?: boolean | undefined
  onDecision?: ((decision: ToolDecision) => void) | undefined
  icon?: ReactNode
  title?: ReactNode
  description?: ReactNode
  status?: TraceStatus
  body?: ReactNode
}

export function ToolEditCard({
  view,
  formatter,
  defaultOpen,
  onDecision,
  icon,
  title,
  description,
  status,
  body,
}: ToolEditCardProps) {
  const hasDiff = view.detail.diff !== undefined
  const content = body ?? (hasDiff ? <ToolDiff view={view} /> : undefined)
  return (
    <Trace>
      <ToolCall.Root
        view={view}
        formatter={formatter}
        defaultOpen={defaultOpen}
        onDecision={onDecision}
      >
        <CallLine icon={icon} title={title} description={description} status={status} />
      </ToolCall.Root>
      {content === undefined ? null : content}
    </Trace>
  )
}
