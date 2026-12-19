import { answeredApproval, EDecision, type CallId, type EventDraft } from '@dltech/atlas-core'
import { ToolDispatcher, type DispatchArgs } from '@dltech/atlas-agent'

import type { CreateAgentOptions } from '../types'
import { approvalAwaitingOf } from './answer'
import { approvalDecisionOf, approvalDeniedReason, approvalRequestedReason } from './policy'
import { EToolApproval, type ToolApproval } from './types'

export type ApprovalDispatcherArgs = {
  dispatcher: ToolDispatcher
  tools: CreateAgentOptions['tools']
  toolApproval: ToolApproval | undefined
  /** Tool names that always run, whatever the approval policy says. */
  bypass?: readonly string[] | undefined
}

const deniedDraft = (args: { callId: CallId; name: string; reason: string }): EventDraft => ({
  type: 'tool-denied',
  callId: args.callId,
  name: args.name,
  reason: args.reason,
})

const requestedDraft = (args: { callId: CallId; name: string; reason: string }): EventDraft => ({
  type: 'approval-requested',
  callId: args.callId,
  reason: args.reason,
})

class ApprovalToolDispatcher extends ToolDispatcher {
  private readonly args: ApprovalDispatcherArgs

  constructor(args: ApprovalDispatcherArgs) {
    super()
    this.args = args
  }

  override async dispatch(call: DispatchArgs): Promise<readonly EventDraft[]> {
    if (this.args.bypass?.includes(call.call.name) === true)
      return this.args.dispatcher.dispatch(call)
    const callId = call.call.callId
    if (approvalAwaitingOf({ events: call.events, callId })) return []
    const settled = answeredApproval({ events: call.events, callId })
    if (settled !== undefined) return await this.settled({ call, decision: settled.decision })

    const request = { name: call.call.name, input: call.call.input, callId: call.call.callId }
    const decision = await approvalDecisionOf({
      tools: this.args.tools,
      toolApproval: this.args.toolApproval,
      request,
    })

    if (decision.status === undefined || decision.status === EToolApproval.Approved) {
      return this.args.dispatcher.dispatch(call)
    }
    if (decision.status === EToolApproval.Denied) {
      return [
        deniedDraft({
          callId: call.call.callId,
          name: call.call.name,
          reason: approvalDeniedReason({ decision, name: call.call.name }),
        }),
      ]
    }
    return [
      requestedDraft({
        callId: call.call.callId,
        name: call.call.name,
        reason: approvalRequestedReason({ decision, name: call.call.name }),
      }),
    ]
  }

  private async settled(args: {
    call: DispatchArgs
    decision: EDecision
  }): Promise<readonly EventDraft[]> {
    if (args.decision === EDecision.Allow) return this.args.dispatcher.dispatch(args.call)
    return [
      deniedDraft({
        callId: args.call.call.callId,
        name: args.call.call.name,
        reason: 'the approval for this call was denied',
      }),
    ]
  }
}

export const approvalDispatcher = (args: ApprovalDispatcherArgs): ToolDispatcher =>
  new ApprovalToolDispatcher(args)
