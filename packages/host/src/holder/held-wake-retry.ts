import { EHeldAction, type InboxEntry, type ThreadId } from '@dltech/atlas-core'

import { isWakeRetryEntry } from './held-inbox'
import type { HeldPrepare } from './held-prepare'
import type { HeldSessionDeps } from './held-session-deps'
import { recordHeldWake } from './held-wake-row'
import type { SessionRuntime } from './ports'
import type { SessionRecord } from './record/record-adapter'

type HeldWorkspace = {
  deps: HeldSessionDeps
  wakeSignal: AbortSignal
  runtime(): SessionRuntime | undefined
  record(): SessionRecord | undefined
  prepare: HeldPrepare
}

export const retryFailedWorkspace = (args: { held: HeldWorkspace; threadId: ThreadId }): void => {
  const runtime = args.held.runtime()
  if (runtime?.workspaceGate?.settled !== 'failed') return
  const attempt = runtime.prepare()
  void attempt.catch(() => undefined)
  const record = args.held.record()
  if (record === undefined) return
  recordHeldWake({
    deps: args.held.deps,
    record,
    threadId: args.threadId,
    runtime,
    signal: args.held.wakeSignal,
  })
  args.held.prepare.followWorkspace({ record, threadId: args.threadId, attempt })
}

export const settleWakeRetries = async (args: {
  action: EHeldAction
  entries: readonly InboxEntry[]
  pending: boolean
  settle: ((entries: readonly InboxEntry[]) => Promise<void>) | undefined
  held: HeldWorkspace
  threadId: ThreadId
}): Promise<boolean> => {
  if (args.action !== EHeldAction.Wait && args.action !== EHeldAction.Release) return false
  if (args.settle === undefined || !args.entries.some(isWakeRetryEntry)) return false
  await args.settle(args.entries)
  if (args.pending) retryFailedWorkspace({ held: args.held, threadId: args.threadId })
  return true
}
