import type { DiffHunk, DiffLine } from '@dltech/atlas-core'
import type { ButtonHTMLAttributes, HTMLAttributes, MouseEvent, ReactNode } from 'react'

import type { ToolView } from '../view/types'
import { useToolCall } from './context'
import { DECISION_TEXT } from './formatter'
import { Slot } from './slot'

type DivProps = HTMLAttributes<HTMLElement> & { asChild?: boolean | undefined }

const dataOf = (view: ToolView): Record<string, string> => ({
  'data-kind': view.kind,
  'data-state': view.state,
  'data-tone': view.tone,
})

export type ToolCallDiffProps = DivProps & {
  renderLine?: ((line: DiffLine, hunk: DiffHunk) => ReactNode) | undefined
}

function ToolCallDiff({ asChild, renderLine, children, ...props }: ToolCallDiffProps) {
  const call = useToolCall()
  const diff = call.view.detail.diff
  const Component = asChild === true ? Slot : 'div'
  if (diff === undefined) return null

  return (
    <Component
      data-part="diff"
      data-path={diff.path}
      data-added={diff.added}
      data-removed={diff.removed}
      {...dataOf(call.view)}
      {...props}
    >
      {children ??
        diff.hunks.flatMap((hunk) => [
          <div
            key={`hunk-${hunk.oldStart}-${hunk.newStart}`}
            data-part="diff-hunk"
            data-heading={hunk.heading}
          >
            {hunk.heading}
          </div>,
          ...hunk.lines.map((line, index) =>
            renderLine === undefined ? (
              <div
                key={`line-${hunk.oldStart}-${index}`}
                data-part="diff-line"
                data-line={line.kind}
                data-old={line.oldNumber ?? undefined}
                data-new={line.newNumber ?? undefined}
              >
                {line.text}
              </div>
            ) : (
              <div
                key={`line-${hunk.oldStart}-${index}`}
                data-part="diff-line"
                data-line={line.kind}
              >
                {renderLine(line, hunk)}
              </div>
            ),
          ),
        ])}
    </Component>
  )
}

export type ToolCallOutputProps = DivProps & { excerpt?: number | undefined }

function ToolCallOutput({ asChild, excerpt, children, ...props }: ToolCallOutputProps) {
  const call = useToolCall()
  const lines = call.view.detail.lines
  if (lines.length === 0) return null
  const shown = excerpt === undefined ? lines : lines.slice(-excerpt)
  const Component = asChild === true ? Slot : 'pre'

  return (
    <Component data-part="output" data-lines={shown.length} {...dataOf(call.view)} {...props}>
      {children ?? shown.join('\n')}
    </Component>
  )
}

function ToolCallApproval({ asChild, children, ...props }: DivProps) {
  const call = useToolCall()
  if (call.view.approval === undefined) return null
  const Component = asChild === true ? Slot : 'div'
  return (
    <Component
      data-part="approval"
      data-approval-id={call.view.approval.approvalId}
      {...dataOf(call.view)}
      {...props}
    >
      {children ?? call.formatter.title(call.view)}
    </Component>
  )
}

type DecisionProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  asChild?: boolean | undefined
  children?: ReactNode
}

function Decision({
  approved,
  asChild,
  children,
  onClick,
  ...props
}: DecisionProps & { approved: boolean }) {
  const call = useToolCall()
  const handleClick = (event: MouseEvent<HTMLButtonElement>) => {
    onClick?.(event)
    const approval = call.view.approval
    if (approval === undefined) return
    call.onDecision?.({ approved, approval, view: call.view })
  }
  const Component = asChild === true ? Slot : 'button'
  return (
    <Component
      type={asChild === true ? undefined : 'button'}
      data-part={approved ? 'approve' : 'deny'}
      disabled={call.view.approval === undefined}
      aria-label={approved ? DECISION_TEXT.approve : DECISION_TEXT.deny}
      {...props}
      onClick={handleClick}
    >
      {children ?? (approved ? DECISION_TEXT.approve : DECISION_TEXT.deny)}
    </Component>
  )
}

function ToolCallApprove(props: DecisionProps) {
  return <Decision approved {...props} />
}

function ToolCallDeny(props: DecisionProps) {
  return <Decision approved={false} {...props} />
}

export const DiffParts = { Diff: ToolCallDiff, Output: ToolCallOutput }
export const ApprovalParts = {
  Approval: ToolCallApproval,
  Approve: ToolCallApprove,
  Deny: ToolCallDeny,
}
