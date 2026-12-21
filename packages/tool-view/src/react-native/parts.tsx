import type { DiffHunk, DiffLine } from '@dltech/atlas-core'
import { useId, useState, type ReactNode } from 'react'
import { Pressable, Text, View, type PressableProps, type ViewProps } from 'react-native'

import type { ToolView } from '../view/types'
import {
  formatterOr,
  ToolCallContext,
  ToolGroupContext,
  useToolCall,
  useToolGroupOrNone,
  type ToolDecision,
} from '../react/context'
import { DECISION_TEXT, type ToolFormatter } from '../react/formatter'
import {
  ToolCallElapsed,
  ToolCallStats,
  ToolCallStatus,
  ToolCallTarget,
  ToolCallTitle,
  ToolGroupMeasure,
  ToolGroupSummary,
} from './text-parts'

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

const traitOf = (view: ToolView): string => `${view.kind}:${view.state}:${view.tone}`

function ToolGroupRoot({ views = [], formatter, onDecision, children }: ToolGroupRootProps) {
  const resolved = formatterOr(formatter)
  return (
    <ToolGroupContext.Provider value={{ views, formatter: resolved, onDecision }}>
      <View testID="tool-group" accessibilityLabel={resolved.group(views)}>
        {children}
      </View>
    </ToolGroupContext.Provider>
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
      <View testID={`tool-call-${traitOf(view)}`}>{children}</View>
    </ToolCallContext.Provider>
  )
}

function ToolCallTrigger({ onPress, accessibilityLabel, children, ...props }: PressableProps) {
  const call = useToolCall()
  const handlePress: PressableProps['onPress'] = (event) => {
    onPress?.(event)
    call.setOpen(!call.open)
  }

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ expanded: call.open }}
      accessibilityLabel={accessibilityLabel ?? call.formatter.title(call.view)}
      testID={`tool-trigger-${traitOf(call.view)}`}
      {...props}
      onPress={handlePress}
    >
      {children}
    </Pressable>
  )
}

function ToolCallContent({ children, ...props }: ViewProps) {
  const call = useToolCall()
  if (!call.open) return null
  return (
    <View testID={`tool-content-${traitOf(call.view)}`} {...props}>
      {children}
    </View>
  )
}

export type ToolCallDiffProps = ViewProps & {
  renderLine?: ((line: DiffLine, hunk: DiffHunk) => ReactNode) | undefined
}

function ToolCallDiff({ renderLine, children, ...props }: ToolCallDiffProps) {
  const call = useToolCall()
  const diff = call.view.detail.diff
  if (diff === undefined) return null

  return (
    <View testID={`tool-diff-${traitOf(call.view)}`} {...props}>
      {children ??
        diff.hunks.flatMap((hunk) => [
          <Text key={`hunk-${hunk.oldStart}-${hunk.newStart}`}>{hunk.heading}</Text>,
          ...hunk.lines.map((line, index) => (
            <View key={`line-${hunk.oldStart}-${index}`}>
              {renderLine === undefined ? <Text>{line.text}</Text> : renderLine(line, hunk)}
            </View>
          )),
        ])}
    </View>
  )
}

export type ToolCallOutputProps = ViewProps & { excerpt?: number | undefined }

function ToolCallOutput({ excerpt, children, ...props }: ToolCallOutputProps) {
  const call = useToolCall()
  const lines = call.view.detail.lines
  if (lines.length === 0) return null
  const shown = excerpt === undefined ? lines : lines.slice(-excerpt)

  return (
    <View testID={`tool-output-${traitOf(call.view)}`} {...props}>
      {children ?? <Text>{shown.join('\n')}</Text>}
    </View>
  )
}

function ToolCallApproval({ children, ...props }: ViewProps) {
  const call = useToolCall()
  if (call.view.approval === undefined) return null
  return (
    <View testID={`tool-approval-${traitOf(call.view)}`} {...props}>
      {children ?? <Text>{call.formatter.title(call.view)}</Text>}
    </View>
  )
}

type DecisionProps = PressableProps & { children?: ReactNode }

function Decision({
  approved,
  onPress,
  children,
  ...props
}: DecisionProps & { approved: boolean }) {
  const call = useToolCall()
  const available = call.view.approval !== undefined
  const handlePress: PressableProps['onPress'] = (event) => {
    onPress?.(event)
    const approval = call.view.approval
    if (approval === undefined) return
    call.onDecision?.({ approved, approval, view: call.view })
  }

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: !available }}
      disabled={!available}
      testID={`tool-${approved ? 'approve' : 'deny'}-${traitOf(call.view)}`}
      {...props}
      onPress={handlePress}
    >
      {children ?? <Text>{approved ? DECISION_TEXT.approve : DECISION_TEXT.deny}</Text>}
    </Pressable>
  )
}

function ToolCallApprove(props: DecisionProps) {
  return <Decision approved {...props} />
}

function ToolCallDeny(props: DecisionProps) {
  return <Decision approved={false} {...props} />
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
  Diff: ToolCallDiff,
  Output: ToolCallOutput,
  Approval: ToolCallApproval,
  Approve: ToolCallApprove,
  Deny: ToolCallDeny,
}
