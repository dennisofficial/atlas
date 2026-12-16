import { crashSettlePolicyOf, ECrashedCall } from '@dltech/atlas-agent'
import type { PendingCall } from '@dltech/atlas-core'

import { scopeKeyOf } from '../calls/call-scope'
import { recordedStepsOf } from './record/call-steps'
import type { SessionRecord } from './record/record-adapter'
import type { SessionRuntime } from './ports'

export const crashSettleOf = (args: {
  runtime: SessionRuntime
  record: Pick<SessionRecord, 'eventCache'>
  call: PendingCall
}): ECrashedCall =>
  crashSettlePolicyOf({
    call: args.call,
    effectOf: args.runtime.effectOf,
    ownedByDaemon: (call) => args.runtime.daemonTools.has(call.name),
    ownedByRecordedStep: (call) =>
      recordedStepsOf({
        record: args.record,
        scopeKey: scopeKeyOf({ runId: call.runId, callId: call.callId }),
      }).length > 0,
  })
