import { ApprovalParts, DiffParts } from './content-parts'
import { ToolCall as CallParts } from './parts'

export { ToolGroup } from './parts'
export const ToolCall = { ...CallParts, ...DiffParts, ...ApprovalParts }

export type {
  ToolCallContentProps,
  ToolCallRootProps,
  ToolCallTriggerProps,
  ToolGroupRootProps,
} from './parts'
export type { ToolCallDiffProps, ToolCallOutputProps } from './content-parts'
export {
  DECISION_TEXT,
  DEFAULT_FORMATTER,
  cloudFormatter,
  type ToolFormatter,
} from './formatter'
export { useToolCalls, type UseToolCallsOptions } from './hooks'
export type { ToolDecision } from './context'
export { useToolCall, useToolGroup } from './context'
export { isToolView, toolCallOfPart, toolCallsFrom, toolViewsFrom } from '../read-calls'
