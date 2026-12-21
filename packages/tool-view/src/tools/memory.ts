import { ECallState, type ToolCall } from '../tool-runs'
import {
  ECountUnit,
  EMemoryAction,
  EStatus,
  ETargetKind,
  countOf,
  statusOf,
  type ToolMeasure,
} from '../view/target'
import { EDetail, EGather, EToolClass, type Classified } from './kinds'
import { inputOf, lineCount, num, outputOf, str } from './reading'

const subjectOf = (call: ToolCall): string => str(inputOf(call).name) ?? 'a memory'

const MEMORY_TOOLS: ReadonlySet<string> = new Set([
  'memory',
  'read_memory',
  'write_memory',
  'edit_memory',
  'delete_memory',
])

export const isMemoryTool = (name: string): boolean => MEMORY_TOOLS.has(name)

function recalled(call: ToolCall): Classified {
  const lines = num(outputOf(call).lines) ?? lineCount(call.modelText)

  return {
    klass: EToolClass.Gathered,
    gather: EGather.Recall,
    target: { kind: ETargetKind.Memory, action: EMemoryAction.Recall, value: subjectOf(call) },
    failed: false,
    measure: countOf(ECountUnit.Line, lines),
    metric: lines,
    detail: EDetail.File,
  }
}

const changed = (args: {
  action: EMemoryAction
  subject: string
  measure: ToolMeasure
  detail: EDetail
}): Classified => ({
  klass: EToolClass.Change,
  gather: null,
  target: { kind: ETargetKind.Memory, action: args.action, value: args.subject },
  failed: false,
  measure: args.measure,
  metric: null,
  detail: args.detail,
})

const remembered = (subject: string): Classified =>
  changed({
    action: EMemoryAction.Remember,
    subject,
    measure: statusOf(EStatus.Saved),
    detail: EDetail.Created,
  })

const revised = (subject: string): Classified =>
  changed({
    action: EMemoryAction.Revise,
    subject,
    measure: statusOf(EStatus.Saved),
    detail: EDetail.None,
  })

const forgot = (subject: string): Classified =>
  changed({
    action: EMemoryAction.Forget,
    subject,
    measure: statusOf(EStatus.Forgotten),
    detail: EDetail.None,
  })

const actionCall = (call: ToolCall, subject: string): Classified | null => {
  switch (str(inputOf(call).action)) {
    case 'read':
      return recalled(call)
    case 'write':
      return remembered(subject)
    case 'edit':
      return revised(subject)
    case 'delete':
      return forgot(subject)
    default:
      return null
  }
}

export function memoryCall(call: ToolCall): Classified | null {
  if (call.state !== ECallState.Ok) return null

  switch (call.name) {
    case 'read_memory':
      return recalled(call)
    case 'write_memory':
      return remembered(subjectOf(call))
    case 'edit_memory':
      return revised(subjectOf(call))
    case 'delete_memory':
      return forgot(subjectOf(call))
    case 'memory':
      return actionCall(call, subjectOf(call))
    default:
      return null
  }
}
