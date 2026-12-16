import {
  EDecision,
  toCallId,
  type CallId,
  type Event,
  type IdPort,
  type ThreadId,
} from '@dltech/atlas-core'

import type { SdkRecord } from '../store-record'
import type { ApprovalAnswer } from './types'

export class SdkApprovalError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'SdkApprovalError'
  }
}

export const approvalAwaitingOf = (args: { events: readonly Event[]; callId: CallId }): boolean => {
  let awaiting = false
  for (const event of args.events) {
    if (!('callId' in event) || event.callId !== args.callId) continue
    if (event.type === 'approval-requested') awaiting = true
    if (event.type === 'approval-answered') awaiting = false
    if (event.type === 'tool-called') awaiting = false
  }
  return awaiting
}

export const answerApproval = async (args: {
  answer: ApprovalAnswer
  threadId: ThreadId
  record: SdkRecord
  ids: IdPort
}): Promise<void> => {
  if (typeof args.answer.approved !== 'boolean') {
    throw new SdkApprovalError(
      `an approval answer must be a boolean; call ${args.answer.callId} stays paused`,
    )
  }

  const events = await args.record.composedEvents({ threadId: args.threadId })
  const callId = toCallId(args.answer.callId)
  if (!approvalAwaitingOf({ events, callId })) {
    throw new SdkApprovalError(`call ${args.answer.callId} is not awaiting approval`)
  }

  await args.record.append({
    threadId: args.threadId,
    runId: args.ids.nextRunId(),
    drafts: [
      {
        type: 'approval-answered',
        callId,
        decision: args.answer.approved ? EDecision.Allow : EDecision.Deny,
      },
    ],
  })
}
