import {
  useId,
  useState,
  type ButtonHTMLAttributes,
  type HTMLAttributes,
  type MouseEvent,
  type ReactNode,
} from 'react'

import type { ToolView } from '../view/types'
import {
  formatterOr,
  ToolCallContext,
  ToolGroupContext,
  useToolCall,
  useToolGroup,
  useToolGroupOrNone,
  type ToolDecision,
} from './context'
import type { ToolFormatter } from './formatter'
import { Slot } from './slot'

type DivProps = HTMLAttributes<HTMLElement>

export type ToolGroupRootProps = {
  views?: readonly ToolView[]
  formatter?: ToolFormatter | undefined
  onDecision?: ((decision: ToolDecision) => void) | undefined
  children?: ReactNode
}

export type ToolCallRootProps = {
  view: ToolView
  formatter?: ToolFormatter | undefined
  open?: boolean | undefined
  defaultOpen?: boolean | undefined
  onOpenChange?: ((open: boolean) => void) | undefined
  onDecision?: ((decision: ToolDecision) => void) | undefined
  children?: ReactNode
}

const dataOf = (view: ToolView): Record<string, string> => ({
  'data-kind': view.kind,
  'data-state': view.state,
  'data-tone': view.tone,
})

function ToolGroupRoot({ views = [], formatter, onDecision, children }: ToolGroupRootProps) {
  return (
    <ToolGroupContext.Provider value={{ views, formatter: formatterOr(formatter), onDecision }}>
      <div data-part="tool-group" data-count={views.length}>
        {children}
      </div>
    </ToolGroupContext.Provider>
  )
}

export type ToolGroupSummaryProps = DivProps & { asChild?: boolean | undefined }

function ToolGroupSummary({ asChild, children, ...props }: ToolGroupSummaryProps) {
  const group = useToolGroup()
  const Component = asChild === true ? Slot : 'div'
  return (
    <Component data-part="group-summary" {...props}>
      {children ?? group.formatter.sentence(group.views)}
    </Component>
  )
}

function ToolGroupMeasure({ asChild, children, ...props }: ToolGroupSummaryProps) {
  const group = useToolGroup()
  const Component = asChild === true ? Slot : 'div'
  return (
    <Component data-part="group-measure" {...props}>
      {children ?? group.formatter.measure(group.views)}
    </Component>
  )
}

function ToolCallRoot(props: ToolCallRootProps) {
  const { view, formatter, open, defaultOpen, onOpenChange, onDecision, children } = props
  const [chosen, setChosen] = useState<boolean | undefined>(undefined)
  const contentId = useId()
  const expanded = open ?? chosen ?? defaultOpen ?? false
  const group = useToolGroupOrNone()

  const handleOpenChange = (next: boolean) => {
    if (open === undefined) setChosen(next)
    onOpenChange?.(next)
  }

  return (
    <ToolCallContext.Provider
      value={{
        view,
        formatter: formatterOr(formatter ?? group?.formatter),
        open: expanded,
        contentId,
        setOpen: handleOpenChange,
        onDecision: onDecision ?? group?.onDecision,
      }}
    >
      <div
        data-part="tool-call"
        data-open={expanded ? '' : undefined}
        data-failed={view.failed ? '' : undefined}
        {...dataOf(view)}
        {...(view.elapsedMs === null ? {} : { 'data-elapsed': String(view.elapsedMs) })}
      >
        {children}
      </div>
    </ToolCallContext.Provider>
  )
}

export type ToolCallTriggerProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  asChild?: boolean | undefined
}

function ToolCallTrigger({ asChild, children, onClick, ...props }: ToolCallTriggerProps) {
  const call = useToolCall()
  const Component = asChild === true ? Slot : 'button'
  const handleClick = (event: MouseEvent<HTMLButtonElement>) => {
    onClick?.(event)
    call.setOpen(!call.open)
  }

  return (
    <Component
      type={asChild === true ? undefined : 'button'}
      data-part="trigger"
      aria-expanded={call.open}
      aria-controls={call.contentId}
      data-open={call.open ? '' : undefined}
      {...dataOf(call.view)}
      {...props}
      onClick={handleClick}
    >
      {children}
    </Component>
  )
}

export type ToolCallContentProps = DivProps & { asChild?: boolean | undefined }

function ToolCallContent({ asChild, children, hidden, ...props }: ToolCallContentProps) {
  const call = useToolCall()
  const Component = asChild === true ? Slot : 'div'
  return (
    <Component
      id={call.contentId}
      data-part="content"
      data-open={call.open ? '' : undefined}
      hidden={hidden ?? !call.open}
      {...dataOf(call.view)}
      {...props}
    >
      {children}
    </Component>
  )
}

function ToolCallTitle({ asChild, children, ...props }: ToolGroupSummaryProps) {
  const call = useToolCall()
  const Component = asChild === true ? Slot : 'span'
  return (
    <Component data-part="title" {...dataOf(call.view)} {...props}>
      {children ?? call.formatter.title(call.view)}
    </Component>
  )
}

function ToolCallTarget({ asChild, children, ...props }: ToolGroupSummaryProps) {
  const call = useToolCall()
  const Component = asChild === true ? Slot : 'span'
  return (
    <Component data-part="target" {...dataOf(call.view)} {...props}>
      {children ?? call.formatter.target(call.view)}
    </Component>
  )
}

function ToolCallStatus({ asChild, children, ...props }: ToolGroupSummaryProps) {
  const call = useToolCall()
  const Component = asChild === true ? Slot : 'span'
  return (
    <Component data-part="status" {...dataOf(call.view)} {...props}>
      {children ?? call.formatter.state(call.view)}
    </Component>
  )
}

function ToolCallStats({ asChild, children, ...props }: ToolGroupSummaryProps) {
  const call = useToolCall()
  const Component = asChild === true ? Slot : 'span'
  return (
    <Component data-part="stats" {...dataOf(call.view)} {...props}>
      {children ?? call.formatter.stats(call.view)}
    </Component>
  )
}

function ToolCallElapsed({ asChild, children, ...props }: ToolGroupSummaryProps) {
  const call = useToolCall()
  const elapsed = call.view.elapsedMs
  if (elapsed === null) return null
  const Component = asChild === true ? Slot : 'span'
  return (
    <Component data-part="elapsed" {...dataOf(call.view)} {...props}>
      {children ?? call.formatter.elapsed(elapsed)}
    </Component>
  )
}

export const ToolGroup = {
  Root: ToolGroupRoot,
  Summary: ToolGroupSummary,
  Measure: ToolGroupMeasure,
}

export const ToolCall = {
  Root: ToolCallRoot,
  Trigger: ToolCallTrigger,
  Content: ToolCallContent,
  Title: ToolCallTitle,
  Target: ToolCallTarget,
  Status: ToolCallStatus,
  Stats: ToolCallStats,
  Elapsed: ToolCallElapsed,
}
