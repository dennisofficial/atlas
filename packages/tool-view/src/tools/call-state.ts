import type { ToolCall } from '../tool-runs'
import { EStatus, statusOf, textTarget } from '../view/target'
import { EDetail, EToolClass, type Classified } from './kinds'
import { targetOf } from './reading'

export const awaitingApproval = (args: { call: ToolCall; cwd: string }): Classified => ({
  klass: EToolClass.Command,
  gather: null,
  target: textTarget(targetOf(args) ?? args.call.name),
  failed: false,
  measure: statusOf(EStatus.Awaiting),
  metric: null,
  detail: args.call.note === null ? EDetail.None : EDetail.Reason,
})

export const denied = (args: { call: ToolCall; cwd: string }): Classified => ({
  klass: EToolClass.Command,
  gather: null,
  target: textTarget(targetOf(args) ?? args.call.name),
  failed: true,
  measure: statusOf(EStatus.Denied),
  metric: null,
  detail: args.call.note === null ? EDetail.None : EDetail.Reason,
})
