import { ECallState, type ToolCall } from '../tool-runs'
import {
  ECountUnit,
  EMemoryAction,
  EStatus,
  ETargetKind,
  countOf,
  statusOf,
  type ToolMeasure,
  type ToolTarget,
} from '../view/target'
import { EDetail, EGather, EToolClass, type Classified } from './kinds'
import { inputOf, lineCount, num, outputOf, str } from './reading'

const subjectOf = (call: ToolCall): string | undefined => str(inputOf(call).name)

const memoryTarget = (args: {
  action: EMemoryAction
  subject: string | undefined
}): Extract<ToolTarget, { kind: ETargetKind.Memory }> => ({
  kind: ETargetKind.Memory,
  action: args.action,
  ...(args.subject === undefined ? {} : { value: args.subject }),
})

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
    target: memoryTarget({ action: EMemoryAction.Recall, subject: subjectOf(call) }),
    failed: false,
    measure: countOf(ECountUnit.Line, lines),
    metric: lines,
    detail: EDetail.File,
  }
}

const changed = (args: {
  action: EMemoryAction
  subject: string | undefined
  measure: ToolMeasure
  detail: EDetail
}): Classified => ({
  klass: EToolClass.Change,
  gather: null,
  target: memoryTarget({ action: args.action, subject: args.subject }),
  failed: false,
  measure: args.measure,
  metric: null,
  detail: args.detail,
})

const remembered = (subject: string | undefined): Classified =>
  changed({
    action: EMemoryAction.Remember,
    subject,
    measure: statusOf(EStatus.Saved),
    detail: EDetail.Created,
  })

const revised = (subject: string | undefined): Classified =>
  changed({
    action: EMemoryAction.Revise,
    subject,
    measure: statusOf(EStatus.Saved),
    detail: EDetail.None,
  })

const forgot = (subject: string | undefined): Classified =>
  changed({
    action: EMemoryAction.Forget,
    subject,
    measure: statusOf(EStatus.Forgotten),
    detail: EDetail.None,
  })

const actionCall = (call: ToolCall, subject: string | undefined): Classified | null => {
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
