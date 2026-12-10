import { pendingCallsOf, type PendingCall, type ThreadId } from '@dltech/atlas-core'

import { scopeKeyOf } from '../calls/call-scope'
import type { HeldSessionDeps } from './held-session-deps'
import type { SessionRuntime } from './ports'
import type { SessionRecord } from './record/record-adapter'
import { payStopDebts, stopOwedDraftOf } from './stop-debts'

const interruptedDraftOf = (call: PendingCall) => ({
  type: 'tool-result' as const,
  callId: call.callId,
  name: call.name,
  interrupted: true,
  error: { message: `${call.name} was cancelled because the session was archived` },
})

export const stopOutstandingCallsOf = async (args: {
  deps: HeldSessionDeps
  record: SessionRecord | undefined
  runtime: SessionRuntime | undefined
  threadId: ThreadId
}): Promise<void> => {
  const { record, runtime } = args
  if (record === undefined || runtime === undefined) return
  const calls = pendingCallsOf(record.eventCache().loopState())
  if (calls.length === 0) return
  const runId = () => args.deps.ids.nextRunId()
  await record.append({
    threadId: record.threadId,
    runId: runId(),
    drafts: calls.map((call) =>
      stopOwedDraftOf(scopeKeyOf({ runId: call.runId, callId: call.callId })),
    ),
  })
  payStopDebts({ record, calls: runtime.remoteCalls, runId })
  await record.append({
    threadId: record.threadId,
    runId: runId(),
    drafts: calls.map(interruptedDraftOf),
  })
}
